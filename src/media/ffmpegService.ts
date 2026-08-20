// ffmpegService.ts — Core media processing service using direct binary execution.
// Probes files for duration/resolution/audio topology and generates thumbnail PNGs.
// Bypasses fluent-ffmpeg to call static binaries directly via execFile for reliability.
//
// NOTE (Production / vrs-076): ffmpeg-static and ffprobe-static ship binary executables
// inside the npm package. When packaging with electron-builder these binaries must be
// unpacked from the asar archive:
//   asarUnpack: ["node_modules/ffmpeg-static", "node_modules/ffprobe-static"]

import path from 'path'
import fs from 'fs/promises'
import { createHash } from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { createRequire } from 'module'
import { createAudioTopology, type AudioTopology } from '../shared/audioTopology'

const cjsRequire =
  typeof require !== 'undefined' ? require : createRequire((0, eval)('import.meta.url'))
const ffmpegPath: string = cjsRequire('ffmpeg-static') as string
const ffprobePath: string = (cjsRequire('ffprobe-static') as { path: string }).path

/** Resolved static binary paths (for diagnostics / status checks). */
export function getFfmpegBinaryPaths(): { ffmpeg: string; ffprobe: string } {
  return { ffmpeg: ffmpegPath, ffprobe: ffprobePath }
}

const execFileAsync = promisify(execFile)

export interface MediaMetadata {
  duration: number | null // seconds (float), null for images
  width: number | null
  height: number | null
  /** Exact decoded channel topology when audio streams are present; never invented stereo. */
  audioTopology: AudioTopology | null
  /** Actionable probe failure for audio topology; null when topology was built or no audio. */
  audioProbeError: string | null
  /** Content identity used to invalidate stored topology on replace/relink. */
  contentFingerprint: string | null
}

interface FfprobeStream {
  codec_type?: string
  codec_name?: string
  width?: number
  height?: number
  channels?: number
  channel_layout?: string
  sample_rate?: string | number
  sample_fmt?: string
  duration?: string | number
  nb_frames?: string | number
  bits_per_sample?: number
  index?: number
}

interface FfprobeFormat {
  duration?: string | number
  format_name?: string
}

export interface FfprobeJson {
  streams?: FfprobeStream[]
  format?: FfprobeFormat
}

/**
 * Lightweight content fingerprint: size + head sample.
 * Invalidates topology when the file bytes or length change.
 */
export async function computeMediaContentFingerprint(filePath: string): Promise<string> {
  const stat = await fs.stat(filePath)
  const sampleSize = Math.min(65_536, stat.size)
  const handle = await fs.open(filePath, 'r')
  try {
    const buf = Buffer.alloc(sampleSize)
    if (sampleSize > 0) {
      await handle.read(buf, 0, sampleSize, 0)
    }
    return createHash('sha256').update(`${stat.size}:`).update(buf).digest('hex')
  } finally {
    await handle.close()
  }
}

function parsePositiveNumber(value: string | number | undefined): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

function parseNonNegativeNumber(value: string | number | undefined): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/**
 * Build AudioTopology from ffprobe JSON. Does not invent stereo when channel count is missing.
 * Exported for unit tests with fixture stdout.
 */
export function audioTopologyFromFfprobeJson(
  data: FfprobeJson,
  idPrefix: string
): { topology: AudioTopology | null; error: string | null } {
  const audioStreams = (data.streams ?? []).filter((s) => s.codec_type === 'audio')
  if (audioStreams.length === 0) {
    return { topology: null, error: null }
  }

  let totalChannels = 0
  const originalNames: Array<string | null> = []
  let sampleRate: number | null = null
  let sampleFormat: string | null = null
  let layout: string | null = null
  let durationSeconds: number | null = parseNonNegativeNumber(data.format?.duration)
  let sampleCount: number | null = null
  const issues: string[] = []

  for (const stream of audioStreams) {
    const channels = stream.channels
    if (typeof channels !== 'number' || !Number.isInteger(channels) || channels < 1) {
      issues.push(
        `Audio stream #${stream.index ?? '?'} (${stream.codec_name ?? 'unknown'}) did not report channel count; refusing to invent stereo.`
      )
      continue
    }

    for (let i = 0; i < channels; i++) {
      originalNames.push(
        stream.channel_layout
          ? `${stream.channel_layout}[${i}]`
          : stream.codec_name
            ? `${stream.codec_name} ch${totalChannels + i}`
            : null
      )
    }
    totalChannels += channels

    if (sampleRate == null) {
      sampleRate = parsePositiveNumber(stream.sample_rate)
    }
    if (!sampleFormat && stream.sample_fmt) {
      sampleFormat = String(stream.sample_fmt)
    }
    if (!layout && stream.channel_layout) {
      layout = String(stream.channel_layout)
    }
    if (durationSeconds == null) {
      durationSeconds = parseNonNegativeNumber(stream.duration)
    }
    const frames = parsePositiveNumber(stream.nb_frames)
    if (frames != null && sampleRate != null && sampleCount == null) {
      sampleCount = Math.round(frames)
    }
  }

  if (totalChannels < 1) {
    return {
      topology: null,
      error:
        issues[0] ??
        'Could not determine audio channel topology from this file. Check codec support and re-import.'
    }
  }

  if (sampleCount == null && durationSeconds != null && sampleRate != null) {
    sampleCount = Math.round(durationSeconds * sampleRate)
  }

  const topology = createAudioTopology({
    channelCount: totalChannels,
    provenance: 'FILE',
    idPrefix,
    layout,
    sampleRate,
    sampleFormat,
    durationSeconds,
    sampleCount,
    originalNames,
    warning: issues.length > 0 ? issues.join(' ') : undefined
  })

  return { topology, error: issues.length > 0 && topology.channelCount === 0 ? issues[0] : null }
}

/**
 * Probe a media file using ffprobe across ALL streams (video + audio).
 * Never invents stereo. Audio failures set `audioProbeError` with actionable detail.
 */
export async function probeFile(filePath: string): Promise<MediaMetadata | null> {
  let contentFingerprint: string | null = null
  try {
    contentFingerprint = await computeMediaContentFingerprint(filePath)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[ffmpegService] fingerprint failed for "${filePath}": ${msg}`)
  }

  try {
    const { stdout } = await execFileAsync(ffprobePath, [
      '-v',
      'error',
      '-show_entries',
      'stream=index,codec_type,codec_name,width,height,channels,channel_layout,sample_rate,sample_fmt,duration,nb_frames,bits_per_sample',
      '-show_entries',
      'format=duration,format_name',
      '-of',
      'json',
      filePath
    ])

    return mediaMetadataFromFfprobeStdout(stdout, filePath, contentFingerprint)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[ffmpegService] ffprobe failed for "${filePath}": ${msg}`)
    return {
      duration: null,
      width: null,
      height: null,
      audioTopology: null,
      audioProbeError: `ffprobe failed: ${msg}. The file may use an unsupported codec or be corrupt.`,
      contentFingerprint
    }
  }
}

/** Pure parser for unit tests (mock ffprobe stdout JSON). */
export function mediaMetadataFromFfprobeStdout(
  stdout: string,
  filePathForId: string,
  contentFingerprint: string | null = null
): MediaMetadata {
  let data: FfprobeJson
  try {
    data = JSON.parse(stdout) as FfprobeJson
  } catch {
    return {
      duration: null,
      width: null,
      height: null,
      audioTopology: null,
      audioProbeError: 'ffprobe returned invalid JSON; cannot determine media topology.',
      contentFingerprint
    }
  }

  const streams = data.streams ?? []
  const videoStream = streams.find((s) => s.codec_type === 'video')
  const durationStr = data.format?.duration
  const duration = durationStr !== undefined ? Number(durationStr) : null
  const idPrefix = `file:${path.basename(filePathForId)}`
  const { topology, error } = audioTopologyFromFfprobeJson(data, idPrefix)

  return {
    duration: duration !== null && !Number.isNaN(duration) ? duration : null,
    width: videoStream?.width ?? null,
    height: videoStream?.height ?? null,
    audioTopology: topology,
    audioProbeError: error,
    contentFingerprint
  }
}

/**
 * Extract a single video frame as a PNG thumbnail using the ffmpeg binary directly.
 *
 * NOTE: Placing '-i' BEFORE '-ss' (output seeking) is crucial on Windows.
 * Input seeking ('-ss' before '-i') causes ffmpeg to fail to decode parameters,
 * leading to 'unspecified pixel format' and 'Function not implemented' errors.
 *
 * Returns outputPath on success, or null on failure.
 */
export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  seekSeconds = 1
): Promise<string | null> {
  const tryGenerate = async (seek: number): Promise<string | null> => {
    try {
      await execFileAsync(ffmpegPath, [
        '-i',
        videoPath,
        '-ss',
        String(seek),
        '-vframes',
        '1',
        '-y', // overwrite if exists
        outputPath
      ])

      // Validate the file was actually written with content
      const stat = await fs.stat(outputPath)
      if (stat.size > 0) {
        return outputPath
      }
      console.warn(`[ffmpegService] Thumbnail written but empty: "${outputPath}"`)
      return null
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.warn(
        `[ffmpegService] Thumbnail generation failed at ${seek}s for "${videoPath}": ${msg}`
      )
      return null
    }
  }

  let result = await tryGenerate(seekSeconds)
  if (!result && seekSeconds > 0) {
    console.warn(`[ffmpegService] Retrying thumbnail at 0s for "${videoPath}"`)
    result = await tryGenerate(0)
  }

  // Soft-fail: callers (import pipeline) should continue without a thumbnail
  return result
}

export interface ProcessResult {
  metadata: MediaMetadata
  thumbnailPath: string | null
}

/**
 * High-level entry point: probe metadata and (for video/background) generate a thumbnail.
 * Always resolves — failures return null fields rather than throwing.
 * Audio topology errors are surfaced on metadata.audioProbeError (never silent stereo).
 */
export async function processMediaFile(
  filePath: string,
  mediaType: 'image' | 'video' | 'audio' | 'background',
  thumbnailDir: string,
  thumbnailId: string
): Promise<ProcessResult> {
  const metadata = (await probeFile(filePath)) ?? {
    duration: null,
    width: null,
    height: null,
    audioTopology: null,
    audioProbeError: 'Media probe returned no metadata.',
    contentFingerprint: null
  }

  if (metadata.audioProbeError) {
    console.warn(`[ffmpegService] Audio topology probe: ${metadata.audioProbeError}`)
  }

  let thumbnailPath: string | null = null

  if (mediaType === 'video' || mediaType === 'background') {
    const thumbFile = path.join(thumbnailDir, `${thumbnailId}.png`)
    // Seek to 10% of the video duration if known, fallback to 1s
    const seekSeconds =
      metadata.duration && metadata.duration > 0 ? Math.max(0.1, metadata.duration * 0.1) : 1
    thumbnailPath = await generateThumbnail(filePath, thumbFile, seekSeconds)
  }

  return { metadata, thumbnailPath }
}
