/**
 * VersAI production NDI sender (VRS-179).
 * Reads length-prefixed binary frames from stdin; prints JSON status lines to stdout.
 *
 * Packet: [u32 LE magic=0x564E4449 "VNDI"][u8 type][u32 LE len][payload]
 *   type 1 = start JSON  {"name","width","height","fps","alpha"}
 *   type 2 = BGRA video  (width*height*4 bytes; dims from last start)
 *   type 3 = float32 PCM interleaved LE + header in payload:
 *            [u32 samplesPerChannel][u32 channels][u32 sampleRate][floats...]
 *   type 4 = stop
 */
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <thread>
#include <vector>

#include <Processing.NDI.Lib.h>

static const uint32_t kMagic = 0x564E4449u; // VNDI

enum PacketType : uint8_t {
  kStart = 1,
  kVideo = 2,
  kAudio = 3,
  kStop = 4
};

static bool read_exact(void* dst, size_t n) {
  auto* p = static_cast<uint8_t*>(dst);
  size_t got = 0;
  while (got < n) {
    size_t r = fread(p + got, 1, n - got, stdin);
    if (r == 0) return false;
    got += r;
  }
  return true;
}

static void emit_status(const char* phase, const char* detail, uint64_t frames, uint64_t dropped,
                        uint64_t audio) {
  // Single-line JSON for the host to parse.
  printf("{\"phase\":\"%s\",\"detail\":\"%s\",\"framesAccepted\":%llu,\"framesDropped\":%llu,"
         "\"audioChunksAccepted\":%llu}\n",
         phase, detail, (unsigned long long)frames, (unsigned long long)dropped,
         (unsigned long long)audio);
  fflush(stdout);
}

static std::string json_string_field(const std::string& json, const char* key, const char* fallback) {
  std::string needle = std::string("\"") + key + "\":\"";
  auto pos = json.find(needle);
  if (pos == std::string::npos) return fallback;
  pos += needle.size();
  auto end = json.find('"', pos);
  if (end == std::string::npos) return fallback;
  return json.substr(pos, end - pos);
}

static int json_int_field(const std::string& json, const char* key, int fallback) {
  std::string needle = std::string("\"") + key + "\":";
  auto pos = json.find(needle);
  if (pos == std::string::npos) return fallback;
  pos += needle.size();
  return atoi(json.c_str() + pos);
}

int main() {
  if (!NDIlib_initialize()) {
    emit_status("failed", "NDIlib_initialize failed", 0, 0, 0);
    return 1;
  }

  NDIlib_send_instance_t send = nullptr;
  int width = 1920;
  int height = 1080;
  int fps = 30;
  int alpha = 1;
  std::string name = "VersAI Stream";
  uint64_t frames_ok = 0;
  uint64_t frames_drop = 0;
  uint64_t audio_ok = 0;
  std::vector<uint8_t> payload;

  emit_status("starting", "waiting for start", 0, 0, 0);

  while (true) {
    uint32_t magic = 0;
    uint8_t type = 0;
    uint32_t len = 0;
    if (!read_exact(&magic, 4) || !read_exact(&type, 1) || !read_exact(&len, 4)) {
      break;
    }
    if (magic != kMagic) {
      emit_status("failed", "bad magic", frames_ok, frames_drop, audio_ok);
      break;
    }
    if (len > 64u * 1024u * 1024u) {
      emit_status("failed", "payload too large", frames_ok, frames_drop, audio_ok);
      break;
    }
    payload.resize(len);
    if (len > 0 && !read_exact(payload.data(), len)) break;

    if (type == kStop) {
      if (send) {
        NDIlib_send_destroy(send);
        send = nullptr;
      }
      emit_status("disabled", "stopped", frames_ok, frames_drop, audio_ok);
      frames_ok = frames_drop = audio_ok = 0;
      continue;
    }

    if (type == kStart) {
      std::string json(reinterpret_cast<char*>(payload.data()), payload.size());
      name = json_string_field(json, "name", "VersAI Stream");
      width = json_int_field(json, "width", 1920);
      height = json_int_field(json, "height", 1080);
      fps = json_int_field(json, "fps", 30);
      alpha = json_int_field(json, "alpha", 1);
      if (width < 16 || height < 16 || fps < 1) {
        emit_status("failed", "invalid start dims", frames_ok, frames_drop, audio_ok);
        continue;
      }
      if (send) {
        NDIlib_send_destroy(send);
        send = nullptr;
      }
      NDIlib_send_create_t desc;
      desc.p_ndi_name = name.c_str();
      desc.p_groups = nullptr;
      desc.clock_video = true;
      desc.clock_audio = true;
      send = NDIlib_send_create(&desc);
      if (!send) {
        emit_status("failed", "NDIlib_send_create failed", frames_ok, frames_drop, audio_ok);
        continue;
      }
      frames_ok = frames_drop = audio_ok = 0;
      emit_status("starting", "sender created", frames_ok, frames_drop, audio_ok);
      continue;
    }

    if (!send) {
      frames_drop++;
      continue;
    }

    if (type == kVideo) {
      const size_t expect = (size_t)width * (size_t)height * 4u;
      if (payload.size() != expect) {
        frames_drop++;
        emit_status("degraded", "video size mismatch", frames_ok, frames_drop, audio_ok);
        continue;
      }
      // Prefer newest: if receivers are slow, send_video still returns; host drops older frames.
      if (!NDIlib_send_get_no_connections(send, 0)) {
        // Still send so discovery stays warm; mark degraded when no receivers after some frames.
      }
      NDIlib_video_frame_v2_t video{};
      video.xres = width;
      video.yres = height;
      video.FourCC = NDIlib_FourCC_type_BGRA;
      video.frame_rate_N = fps;
      video.frame_rate_D = 1;
      video.picture_aspect_ratio = (float)width / (float)height;
      video.frame_format_type = NDIlib_frame_format_type_progressive;
      video.line_stride_in_bytes = width * 4;
      video.p_data = payload.data();
      (void)alpha;
      NDIlib_send_send_video_v2(send, &video);
      frames_ok++;
      const char* phase = frames_ok < 3 ? "starting" : "live";
      if (frames_ok == 1 || frames_ok % 30 == 0) {
        emit_status(phase, "sending", frames_ok, frames_drop, audio_ok);
      }
      continue;
    }

    if (type == kAudio) {
      if (payload.size() < 12) {
        continue;
      }
      uint32_t samples = 0, channels = 0, rate = 0;
      memcpy(&samples, payload.data(), 4);
      memcpy(&channels, payload.data() + 4, 4);
      memcpy(&rate, payload.data() + 8, 4);
      const size_t floats = (size_t)samples * (size_t)channels;
      if (payload.size() < 12 + floats * sizeof(float) || samples == 0 || channels == 0) {
        continue;
      }
      NDIlib_audio_frame_v2_t audio{};
      audio.sample_rate = (int)rate;
      audio.no_channels = (int)channels;
      audio.no_samples = (int)samples;
      audio.p_data = reinterpret_cast<float*>(payload.data() + 12);
      audio.channel_stride_in_bytes = (int)(samples * sizeof(float));
      // Payload is interleaved; convert to planar in a scratch if needed.
      // NDI v2 expects planar (channel stride). De-interleave when channels > 1.
      std::vector<float> planar;
      if (channels > 1) {
        planar.resize(floats);
        auto* interleaved = reinterpret_cast<float*>(payload.data() + 12);
        for (uint32_t c = 0; c < channels; c++) {
          for (uint32_t s = 0; s < samples; s++) {
            planar[(size_t)c * samples + s] = interleaved[(size_t)s * channels + c];
          }
        }
        audio.p_data = planar.data();
      }
      NDIlib_send_send_audio_v2(send, &audio);
      audio_ok++;
      continue;
    }
  }

  if (send) NDIlib_send_destroy(send);
  NDIlib_destroy();
  emit_status("disabled", "stdin closed", frames_ok, frames_drop, audio_ok);
  return 0;
}
