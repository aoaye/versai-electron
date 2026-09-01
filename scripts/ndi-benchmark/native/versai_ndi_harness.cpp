/**
 * VersAI NDI send harness (VRS-178 throwaway).
 * Prints one JSON object to stdout with send metrics and optional local recv verify.
 */
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include <Processing.NDI.Lib.h>

struct Args {
  int width = 1920;
  int height = 1080;
  int fps = 60;
  double seconds = 5.0;
  int alpha = 0;
  int verify = 1;
  int sends = 1;
  std::string fourcc = "BGRA";
  std::string name = "VersAI-NDI-Bench";
};

static Args parse_args(int argc, char** argv) {
  Args a;
  for (int i = 1; i < argc; i++) {
    auto next = [&](int& i) -> const char* {
      if (i + 1 >= argc) return "";
      return argv[++i];
    };
    if (strcmp(argv[i], "--width") == 0) a.width = atoi(next(i));
    else if (strcmp(argv[i], "--height") == 0) a.height = atoi(next(i));
    else if (strcmp(argv[i], "--fps") == 0) a.fps = atoi(next(i));
    else if (strcmp(argv[i], "--seconds") == 0) a.seconds = atof(next(i));
    else if (strcmp(argv[i], "--alpha") == 0) a.alpha = atoi(next(i));
    else if (strcmp(argv[i], "--verify") == 0) a.verify = atoi(next(i));
    else if (strcmp(argv[i], "--sends") == 0) a.sends = atoi(next(i));
    else if (strcmp(argv[i], "--fourcc") == 0) a.fourcc = next(i);
    else if (strcmp(argv[i], "--name") == 0) a.name = next(i);
    else if (strcmp(argv[i], "--help") == 0) {
      fprintf(stderr, "versai_ndi_harness --width W --height H --fps N --seconds S --alpha 0|1 --verify 0|1 --sends N --name NAME\n");
      exit(0);
    }
  }
  if (a.width < 16 || a.height < 16 || a.fps < 1 || a.seconds <= 0 || a.sends < 1) {
    fprintf(stderr, "invalid args\n");
    exit(2);
  }
  return a;
}

static void fill_bgra(uint8_t* p, int w, int h, int frame, int alpha) {
  const uint8_t px[4] = {
    (uint8_t)(40 + (frame * 3) % 200),
    (uint8_t)(40 + (frame * 5) % 200),
    (uint8_t)(40 + (frame * 7) % 200),
    alpha ? (uint8_t)(128 + (frame % 127)) : (uint8_t)255
  };
  // Solid fill via word writes when opaque; otherwise per-pixel alpha.
  if (!alpha) {
    const uint32_t word = (uint32_t)px[0] | ((uint32_t)px[1] << 8) | ((uint32_t)px[2] << 16) | (255u << 24);
    auto* w32 = reinterpret_cast<uint32_t*>(p);
    const size_t n = (size_t)w * (size_t)h;
    for (size_t i = 0; i < n; i++) w32[i] = word;
  } else {
    for (size_t i = 0, n = (size_t)w * (size_t)h; i < n; i++) {
      p[i * 4 + 0] = px[0];
      p[i * 4 + 1] = px[1];
      p[i * 4 + 2] = px[2];
      p[i * 4 + 3] = px[3];
    }
  }
  const int barX = (frame * 8) % std::max(1, w - 8);
  for (int y = 0; y < h; y++) {
    for (int x = barX; x < barX + 8 && x < w; x++) {
      const size_t i = (size_t)(y * w + x) * 4;
      p[i + 0] = 255;
      p[i + 1] = 255;
      p[i + 2] = 255;
      p[i + 3] = 255;
    }
  }
}

static double percentile(std::vector<double>& v, double p) {
  if (v.empty()) return 0;
  std::sort(v.begin(), v.end());
  const double idx = (p / 100.0) * (v.size() - 1);
  const size_t lo = (size_t)idx;
  const size_t hi = std::min(lo + 1, v.size() - 1);
  const double frac = idx - lo;
  return v[lo] * (1.0 - frac) + v[hi] * frac;
}

int main(int argc, char** argv) {
  const Args args = parse_args(argc, argv);

  if (!NDIlib_initialize()) {
    printf("{\"status\":\"fail-cpu\",\"error\":\"NDIlib_initialize failed\"}\n");
    return 1;
  }

  std::vector<NDIlib_send_instance_t> senders;
  std::vector<std::string> sender_names;
  senders.reserve((size_t)args.sends);
  sender_names.reserve((size_t)args.sends);
  for (int s = 0; s < args.sends; s++) {
    if (args.sends == 1) {
      sender_names.push_back(args.name);
    } else {
      sender_names.push_back(args.name + "-" + std::to_string(s + 1));
    }
    NDIlib_send_create_t desc;
    desc.p_ndi_name = sender_names.back().c_str();
    desc.p_groups = nullptr;
    desc.clock_video = true;
    desc.clock_audio = true;
    NDIlib_send_instance_t send = NDIlib_send_create(&desc);
    if (!send) {
      printf("{\"status\":\"fail-send-create\",\"error\":\"NDIlib_send_create failed\"}\n");
      return 1;
    }
    senders.push_back(send);
  }

  // Prime a few frames so the source appears in discovery before find/recv attach.
  {
    std::vector<uint8_t> prime((size_t)args.width * (size_t)args.height * 4);
    fill_bgra(prime.data(), args.width, args.height, 0, args.alpha);
    NDIlib_video_frame_v2_t pv{};
    pv.xres = args.width;
    pv.yres = args.height;
    pv.FourCC = NDIlib_FourCC_type_BGRA;
    pv.frame_rate_N = args.fps;
    pv.frame_rate_D = 1;
    pv.picture_aspect_ratio = (float)args.width / (float)args.height;
    pv.frame_format_type = NDIlib_frame_format_type_progressive;
    pv.line_stride_in_bytes = args.width * 4;
    pv.p_data = prime.data();
    for (int i = 0; i < 3; i++) {
      for (auto send : senders) NDIlib_send_send_video_v2(send, &pv);
    }
  }

  NDIlib_recv_instance_t recv = nullptr;
  int discovery_sources = 0;
  if (args.verify) {
    NDIlib_find_create_t find_desc;
    find_desc.show_local_sources = true;
    find_desc.p_groups = nullptr;
    find_desc.p_extra_ips = nullptr;
    NDIlib_find_instance_t find = NDIlib_find_create_v2(&find_desc);
    if (find) {
      const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(5);
      NDIlib_source_t match_copy{};
      bool matched = false;
      while (std::chrono::steady_clock::now() < deadline && !matched) {
        NDIlib_find_wait_for_sources(find, 250);
        uint32_t n = 0;
        const NDIlib_source_t* sources = NDIlib_find_get_current_sources(find, &n);
        discovery_sources = (int)n;
        for (uint32_t i = 0; i < n; i++) {
          if (sources[i].p_ndi_name && strstr(sources[i].p_ndi_name, args.name.c_str())) {
            match_copy = sources[i];
            matched = true;
            break;
          }
        }
      }
      if (matched) {
        NDIlib_recv_create_v3_t recv_desc;
        recv_desc.source_to_connect_to = match_copy;
        recv_desc.color_format = NDIlib_recv_color_format_BGRX_BGRA;
        recv_desc.bandwidth = NDIlib_recv_bandwidth_highest;
        recv_desc.allow_video_fields = false;
        recv_desc.p_ndi_recv_name = "VersAI-NDI-Verify";
        recv = NDIlib_recv_create_v3(&recv_desc);
      }
      NDIlib_find_destroy(find);
    }
  }

  const size_t frame_bytes = (size_t)args.width * (size_t)args.height * 4;
  std::vector<uint8_t> pixels(frame_bytes);
  fill_bgra(pixels.data(), args.width, args.height, 0, args.alpha);

  NDIlib_video_frame_v2_t video{};
  video.xres = args.width;
  video.yres = args.height;
  video.FourCC = NDIlib_FourCC_type_BGRA;
  video.frame_rate_N = args.fps;
  video.frame_rate_D = 1;
  video.picture_aspect_ratio = (float)args.width / (float)args.height;
  video.frame_format_type = NDIlib_frame_format_type_progressive;
  video.line_stride_in_bytes = args.width * 4;
  video.p_data = pixels.data();

  const int samples_per_frame = (48000 + args.fps - 1) / args.fps;
  std::vector<float> audio((size_t)samples_per_frame * 2, 0.0f);
  NDIlib_audio_frame_v2_t audio_frame{};
  audio_frame.sample_rate = 48000;
  audio_frame.no_channels = 2;
  audio_frame.no_samples = samples_per_frame;
  audio_frame.p_data = audio.data();
  audio_frame.channel_stride_in_bytes = (int)(sizeof(float) * samples_per_frame);

  const int target_frames = (int)std::ceil(args.seconds * args.fps);
  std::vector<double> intervals_ms;
  intervals_ms.reserve((size_t)target_frames);
  int frames_sent = 0;
  int video_recv = 0;
  int audio_recv = 0;

  const auto t0 = std::chrono::steady_clock::now();
  auto last = t0;

  for (int f = 0; f < target_frames; f++) {
    // Rapid-lyrics-ish motion every frame; static band when alpha=0 and fps low is still patterned.
    fill_bgra(pixels.data(), args.width, args.height, f, args.alpha);
    for (float& s : audio) s = ((f & 1) ? 0.05f : -0.05f);

    for (auto send : senders) {
      NDIlib_send_send_audio_v2(send, &audio_frame);
      NDIlib_send_send_video_v2(send, &video);
    }
    frames_sent++;

    const auto now = std::chrono::steady_clock::now();
    intervals_ms.push_back(std::chrono::duration<double, std::milli>(now - last).count());
    last = now;

    if (recv) {
      NDIlib_video_frame_v2_t rv{};
      NDIlib_audio_frame_v2_t ra{};
      switch (NDIlib_recv_capture_v2(recv, &rv, &ra, nullptr, 0)) {
        case NDIlib_frame_type_video:
          video_recv++;
          NDIlib_recv_free_video_v2(recv, &rv);
          break;
        case NDIlib_frame_type_audio:
          audio_recv++;
          NDIlib_recv_free_audio_v2(recv, &ra);
          break;
        default:
          break;
      }
    }
  }

  // Drain remaining verify frames briefly.
  if (recv) {
    const auto drain_end = std::chrono::steady_clock::now() + std::chrono::milliseconds(500);
    while (std::chrono::steady_clock::now() < drain_end) {
      NDIlib_video_frame_v2_t rv{};
      NDIlib_audio_frame_v2_t ra{};
      switch (NDIlib_recv_capture_v2(recv, &rv, &ra, nullptr, 50)) {
        case NDIlib_frame_type_video:
          video_recv++;
          NDIlib_recv_free_video_v2(recv, &rv);
          break;
        case NDIlib_frame_type_audio:
          audio_recv++;
          NDIlib_recv_free_audio_v2(recv, &ra);
          break;
        default:
          break;
      }
    }
  }

  const auto t1 = std::chrono::steady_clock::now();
  const double wall_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
  const double expected_ms = args.seconds * 1000.0;
  const double achieved_fps = frames_sent / (wall_ms / 1000.0);

  std::vector<double> sorted = intervals_ms;
  const double p50 = percentile(sorted, 50);
  sorted = intervals_ms;
  const double p95 = percentile(sorted, 95);
  sorted = intervals_ms;
  const double p99 = percentile(sorted, 99);

  const char* status = "ok";
  if (args.verify && !recv) {
    status = "fail-discovery";
  } else if (args.verify && video_recv < 1) {
    status = "fail-verify";
  } else if (std::abs(achieved_fps - args.fps) > args.fps * 0.25) {
    status = "fail-cadence";
  }

  printf(
    "{"
    "\"status\":\"%s\","
    "\"platform\":\"%s\","
    "\"arch\":\"%s\","
    "\"width\":%d,"
    "\"height\":%d,"
    "\"fps\":%d,"
    "\"seconds\":%.3f,"
    "\"alpha\":%s,"
    "\"sends\":%d,"
    "\"framesSent\":%d,"
    "\"wallMs\":%.3f,"
    "\"expectedMs\":%.3f,"
    "\"achievedFps\":%.3f,"
    "\"intervalMs\":{\"p50\":%.3f,\"p95\":%.3f,\"p99\":%.3f},"
    "\"verify\":{\"enabled\":%s,\"videoFrames\":%d,\"audioFrames\":%d,\"discoverySources\":%d,\"recvConnected\":%s},"
    "\"fourcc\":\"BGRA\","
    "\"sdk\":\"base\""
    "}\n",
    status,
#ifdef __linux__
    "linux",
#elif defined(__APPLE__)
    "macos",
#else
    "windows",
#endif
#if defined(__x86_64__) || defined(_M_X64)
    "x64",
#elif defined(__aarch64__) || defined(_M_ARM64)
    "arm64",
#else
    "unknown",
#endif
    args.width,
    args.height,
    args.fps,
    args.seconds,
    args.alpha ? "true" : "false",
    args.sends,
    frames_sent,
    wall_ms,
    expected_ms,
    achieved_fps,
    p50,
    p95,
    p99,
    args.verify ? "true" : "false",
    video_recv,
    audio_recv,
    discovery_sources,
    recv ? "true" : "false"
  );

  if (recv) NDIlib_recv_destroy(recv);
  for (auto send : senders) NDIlib_send_destroy(send);
  NDIlib_destroy();
  return strcmp(status, "ok") == 0 ? 0 : 1;
}
