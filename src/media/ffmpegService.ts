// ffmpegService.ts — Core media processing service using fluent-ffmpeg.
// Probes files for duration/resolution and generates thumbnail PNGs for video/background media.
//
// NOTE (Production / vrs-076): ffmpeg-static and ffprobe-static ship binary executables
// inside the npm package. When packaging with electron-builder these binaries must be
// unpacked from the asar archive:
//   asarUnpack: ["node_modules/ffmpeg-static", "node_modules/ffprobe-static"]

import path from 'path'
import fs from 'fs/promises'
import { createRequire } from 'module'
import ffmpeg from 'fluent-ffmpeg'

// createRequire allows require() usage in ESM/TypeScript ESNext contexts
const require = createRequire(import.meta.url)
const ffmpegPath: string = require('ffmpeg-static') as string
const ffprobePath: string = (require('ffprobe-static') as { path: string }).path

// Set binary paths from bundled static packages
ffmpeg.setFfmpegPath(ffmpegPath)
ffmpeg.setFfprobePath(ffprobePath)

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
 * Extract a single frame from a video as a PNG thumbnail.
 * Seeks to `seekSeconds` (default 1s) and outputs to `outputPath`.
 *
 * Uses explicit -vframes/-f image2 output options instead of .frames() which
 * is less reliable across containers/codecs. Also validates the output file
 * size > 0 after ffmpeg signals completion, since ffmpeg can emit 'end'
 * without writing a valid file in some edge cases.
 *
 * Returns the outputPath on success, or null on failure.
 */
export function generateThumbnail(
  videoPath: string,
  outputPath: string,
  seekSeconds = 1
): Promise<string | null> {
  return new Promise((resolve) => {
    ffmpeg(videoPath)
      .inputOption('-ss', String(seekSeconds))
      .outputOptions(['-vframes 1', '-f image2', '-q:v 2'])
      .output(outputPath)
      .on('end', async () => {
        // Validate the output file was actually written with content
        try {
          const stat = await fs.stat(outputPath)
          if (stat.size > 0) {
            resolve(outputPath)
          } else {
            console.warn(`[ffmpegService] Thumbnail generated but empty: "${outputPath}"`)
            resolve(null)
          }
        } catch {
          console.warn(`[ffmpegService] Thumbnail file not found after generation: "${outputPath}"`)
          resolve(null)
        }
      })
      .on('error', (err) => {
        console.warn(`[ffmpegService] Thumbnail generation failed for "${videoPath}":`, err.message)
        resolve(null)
      })
      .run()
  })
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
    thumbnailPath = await generateThumbnail(filePath, thumbFile)
  }

  return { metadata, thumbnailPath }
}
