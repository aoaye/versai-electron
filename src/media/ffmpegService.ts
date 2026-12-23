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
const rawFfmpegPath = cjsRequire('ffmpeg-static') as unknown
const rawFfprobePath = cjsRequire('ffprobe-static') as { path?: unknown } | null | undefined
const ffmpegPath: string = typeof rawFfmpegPath === 'string' ? rawFfmpegPath : ''
const ffprobePath: string =
  typeof rawFfprobePath?.path === 'string'
    ? (normalizeUnpackedAsarPath(rawFfprobePath.path) ?? '')
    : ''

/** Resolved static binary paths (for diagnostics / status checks). */
export function getFfmpegBinaryPaths(): { ffmpeg: string; ffprobe: string } {
  return { ffmpeg: ffmpegPath, ffprobe: ffprobePath }
}

const execFileAsync = promisify(execFile)

// Session-scoped FFmpeg availability cache (CLN-17):
// undefined = not yet resolved, string = usable binary/command, null = unavailable.
let resolvedFfmpegPath: string | null | undefined
let ffmpegUnavailableWarned = false
let pendingFfmpegResolution: Promise<string | null> | null = null

function isEnoentError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as NodeJS.ErrnoException).code === 'ENOENT'
}

function normalizeUnpackedAsarPath(binPath: string | null | undefined): string | null {
  if (!binPath || !binPath.trim()) return null
  return binPath.replace(/([/\\])app\.asar([/\\])/, '$1app.asar.unpacked$2')
}

function warnFfmpegUnavailableOnce(detail?: string): void {
  if (ffmpegUnavailableWarned) return
  ffmpegUnavailableWarned = true
  const suffix = detail ? ` (${detail})` : ''
  console.warn(
    `[ffmpegService] FFmpeg binary unavailable; skipping video thumbnail generation for this session${suffix}`
  )
}

/**
 * Resolve a usable FFmpeg binary path once per session.
 * Prefers `ffmpeg-static` (normalized for `app.asar.unpacked`), falling back to
 * system `ffmpeg` on PATH. Caches unavailability (`null`) and warns once.
 */
export async function resolveFfmpegPath(): Promise<string | null> {
  if (resolvedFfmpegPath !== undefined) return resolvedFfmpegPath
  if (pendingFfmpegResolution) return pendingFfmpegResolution

  pendingFfmpegResolution = (async () => {
    const staticCandidate = normalizeUnpackedAsarPath(ffmpegPath)
    if (staticCandidate) {
      try {
        await fs.access(staticCandidate)
        resolvedFfmpegPath = staticCandidate
        return staticCandidate
      } catch {
        // Static binary missing/quarantined — try system PATH fallback below.
      }
    }

    try {
      await execFileAsync('ffmpeg', ['-version'], { timeout: 5000, windowsHide: true })
      resolvedFfmpegPath = 'ffmpeg'
      return 'ffmpeg'
    } catch (err) {
      resolvedFfmpegPath = null
      const detail = err instanceof Error ? err.message : String(err)
      warnFfmpegUnavailableOnce(detail)
      return null
    } finally {
      pendingFfmpegResolution = null
    }
  })()

  return pendingFfmpegResolution
}

/** Returns `false` once FFmpeg has been determined unavailable in this session. */
export function isFfmpegAvailable(): boolean {
  return resolvedFfmpegPath !== null
}

/** Reset cached FFmpeg availability state (for unit tests). */
export function resetFfmpegAvailabilityForTests(): void {
  resolvedFfmpegPath = undefined
  ffmpegUnavailableWarned = false
  pendingFfmpegResolution = null
}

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
 * Build AudioTopology from ffprobe JSON. Uses the primary (first) audio stream only.
 * Additional audio streams are reported as a warning — never summed into a fake interleaved layout.
 * Does not invent stereo when channel count is missing.
 */
export function audioTopologyFromFfprobeJson(
  data: FfprobeJson,
  idPrefix: string
): { topology: AudioTopology | null; error: string | null } {
  const audioStreams = (data.streams ?? []).filter((s) => s.codec_type === 'audio')
  if (audioStreams.length === 0) {
    return { topology: null, error: null }
  }

  const primary = audioStreams[0]
  const channels = primary.channels
  if (typeof channels !== 'number' || !Number.isInteger(channels) || channels < 1) {
    return {
      topology: null,
      error: `Audio stream #${primary.index ?? '?'} (${primary.codec_name ?? 'unknown'}) did not report channel count; refusing to invent stereo.`
    }
  }

  const sampleRate = parsePositiveNumber(primary.sample_rate)
  const sampleFormat = primary.sample_fmt ? String(primary.sample_fmt) : null
  const layout = primary.channel_layout ? String(primary.channel_layout) : null
  const durationSeconds =
    parseNonNegativeNumber(data.format?.duration) ?? parseNonNegativeNumber(primary.duration)
  let sampleCount: number | null = null
  const frames = parsePositiveNumber(primary.nb_frames)
  if (frames != null) {
    sampleCount = Math.round(frames)
  } else if (durationSeconds != null && sampleRate != null) {
    sampleCount = Math.round(durationSeconds * sampleRate)
  }

  const warnings: string[] = []
  if (audioStreams.length > 1) {
    warnings.push(
      `File has ${audioStreams.length} audio streams; using stream #${primary.index ?? 0} (${channels} ch). Additional streams are not interleaved into this topology.`
    )
  }

  const originalNames = Array.from({ length: channels }, (_, i) =>
    primary.channel_layout
      ? `${primary.channel_layout}[${i}]`
      : primary.codec_name
        ? `${primary.codec_name} ch${i}`
        : null
  )

  const topology = createAudioTopology({
    channelCount: channels,
    provenance: 'FILE',
    idPrefix,
    layout,
    sampleRate,
    sampleFormat,
    durationSeconds,
    sampleCount,
    originalNames,
    warning: warnings.length > 0 ? warnings.join(' ') : undefined
  })

  // Multiple streams → never claim a single known interleaved layout.
  if (audioStreams.length > 1) {
    topology.layoutKnown = false
  }

  return { topology, error: null }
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
  const ffmpegBin = await resolveFfmpegPath()
  if (!ffmpegBin) return null

  const tryGenerate = async (seek: number): Promise<{ path: string | null; enoent: boolean }> => {
    try {
      await execFileAsync(ffmpegBin, [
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
        return { path: outputPath, enoent: false }
      }
      console.warn(`[ffmpegService] Thumbnail written but empty: "${outputPath}"`)
      return { path: null, enoent: false }
    } catch (err) {
      if (isEnoentError(err)) {
        resolvedFfmpegPath = null
        warnFfmpegUnavailableOnce(err instanceof Error ? err.message : String(err))
        return { path: null, enoent: true }
      }
      const msg = err instanceof Error ? err.message : String(err)
      console.warn(
        `[ffmpegService] Thumbnail generation failed at ${seek}s for "${videoPath}": ${msg}`
      )
      return { path: null, enoent: false }
    }
  }

  let attempt = await tryGenerate(seekSeconds)
  if (!attempt.path && !attempt.enoent && seekSeconds > 0) {
    console.warn(`[ffmpegService] Retrying thumbnail at 0s for "${videoPath}"`)
    attempt = await tryGenerate(0)
  }

  // Soft-fail: callers (import pipeline) should continue without a thumbnail
  return attempt.path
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
