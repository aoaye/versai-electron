// ffmpegService.ts — Core media processing service using direct binary execution.
// Probes files for duration/resolution and generates thumbnail PNGs for video/background media.
// Bypasses fluent-ffmpeg to call static binaries directly via execFile for reliability.
//
// NOTE (Production / vrs-076): ffmpeg-static and ffprobe-static ship binary executables
// inside the npm package. When packaging with electron-builder these binaries must be
// unpacked from the asar archive:
//   asarUnpack: ["node_modules/ffmpeg-static", "node_modules/ffprobe-static"]

import path from 'path'
import fs from 'fs/promises'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { createRequire } from 'module'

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
}

/**
 * Probe a media file directly using the ffprobe binary.
 * Returns null if probing fails (e.g. unsupported format, corrupt file).
 */
export async function probeFile(filePath: string): Promise<MediaMetadata | null> {
  try {
    const { stdout } = await execFileAsync(ffprobePath, [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-show_entries',
      'format=duration',
      '-of',
      'json',
      filePath
    ])

    const data = JSON.parse(stdout)
    const videoStream = data.streams?.[0]
    const durationStr = data.format?.duration
    const duration = durationStr ? Number(durationStr) : null

    return {
      duration: duration && !isNaN(duration) ? duration : null,
      width: videoStream?.width ?? null,
      height: videoStream?.height ?? null
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[ffmpegService] ffprobe failed for "${filePath}": ${msg}`)
    return null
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
 */
export async function processMediaFile(
  filePath: string,
  mediaType: 'image' | 'video' | 'audio' | 'background',
  thumbnailDir: string,
  thumbnailId: string
): Promise<ProcessResult> {
  const metadata = (await probeFile(filePath)) ?? { duration: null, width: null, height: null }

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
