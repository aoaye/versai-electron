// ffmpegService.ts — Core media processing service using fluent-ffmpeg.
// Probes files for duration/resolution and generates thumbnail PNGs for video/background media.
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
import ffmpeg from 'fluent-ffmpeg'

// createRequire allows require() usage in ESM/TypeScript ESNext contexts
const require = createRequire(import.meta.url)
const ffmpegPath: string = require('ffmpeg-static') as string
const ffprobePath: string = (require('ffprobe-static') as { path: string }).path

// Set binary paths for fluent-ffmpeg (used for probing)
ffmpeg.setFfmpegPath(ffmpegPath)
ffmpeg.setFfprobePath(ffprobePath)

const execFileAsync = promisify(execFile)

export interface MediaMetadata {
  duration: number | null // seconds (float), null for images
  width: number | null
  height: number | null
}

/**
 * Probe a media file with ffprobe to extract duration and resolution.
 * Returns null if probing fails (e.g. unsupported format, corrupt file).
 */
export function probeFile(filePath: string): Promise<MediaMetadata | null> {
  return new Promise((resolve) => {
    ffmpeg.ffprobe(filePath, (err, data) => {
      if (err || !data) {
        console.warn(`[ffmpegService] ffprobe failed for "${filePath}":`, err?.message)
        resolve(null)
        return
      }

      const videoStream = data.streams?.find((s) => s.codec_type === 'video')
      const duration = data.format?.duration != null ? Number(data.format.duration) : null

      resolve({
        duration: isNaN(duration as number) ? null : duration,
        width: videoStream?.width ?? null,
        height: videoStream?.height ?? null
      })
    })
  })
}

/**
 * Extract a single video frame as a PNG thumbnail using the ffmpeg binary directly.
 *
 * Using execFile rather than the fluent-ffmpeg pipeline avoids Windows-specific
 * quirks where the higher-level API emits 'end' without writing a valid output file.
 * The raw command is: ffmpeg -ss <seek> -i <input> -vframes 1 -y <output>
 *
 * Returns outputPath on success, or null on failure.
 */
export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  seekSeconds = 1
): Promise<string | null> {
  try {
    await execFileAsync(ffmpegPath, [
      '-ss',
      String(seekSeconds),
      '-i',
      videoPath,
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
    console.warn(`[ffmpegService] Thumbnail generation failed for "${videoPath}": ${msg}`)
    return null
  }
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
