/**
 * Privileged local-file:// protocol for serving media (images, video, audio)
 * into the renderer with correct Windows path handling and HTTP Range support.
 *
 * Chromium's media pipeline requires Accept-Ranges / 206 Partial Content for
 * <video> duration, seeking, and reliable playback.
 */

import { protocol, net } from 'electron'
import { createReadStream, promises as fs } from 'fs'
import { Readable } from 'stream'
import path from 'path'
import { pathToFileURL } from 'url'
import { fromLocalFileUrl } from '../shared/utils'

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg; codecs=opus',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac'
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  return MIME_TYPES[ext] || 'application/octet-stream'
}

function parseRangeHeader(
  rangeHeader: string,
  fileSize: number
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim())
  if (!match) return null

  const startStr = match[1]
  const endStr = match[2]

  let start: number
  let end: number

  if (startStr === '' && endStr === '') {
    return null
  }

  if (startStr === '') {
    // suffix: bytes=-500 → last 500 bytes
    const suffix = parseInt(endStr, 10)
    if (Number.isNaN(suffix)) return null
    start = Math.max(0, fileSize - suffix)
    end = fileSize - 1
  } else {
    start = parseInt(startStr, 10)
    end = endStr ? parseInt(endStr, 10) : fileSize - 1
    if (Number.isNaN(start) || Number.isNaN(end)) return null
  }

  if (start < 0 || end < start || start >= fileSize) {
    return null
  }

  end = Math.min(end, fileSize - 1)
  return { start, end }
}

function nodeStreamToWeb(stream: ReturnType<typeof createReadStream>): ReadableStream {
  return Readable.toWeb(stream) as ReadableStream
}

/**
 * Resolve the absolute filesystem path from a local-file:// request URL.
 */
export function resolveLocalFilePath(requestUrl: string): string {
  return fromLocalFileUrl(requestUrl)
}

export function isAllowedLocalMediaPath(filePath: string): boolean {
  if (!filePath || !path.isAbsolute(filePath)) return false
  const ext = path.extname(filePath).toLowerCase()
  return Object.prototype.hasOwnProperty.call(MIME_TYPES, ext)
}

/**
 * Register the privileged local-file scheme. Must be called before app ready.
 */
export function registerLocalFileScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'local-file',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    }
  ])
}

/**
 * Install the local-file protocol handler. Call after app.whenReady().
 */
export function registerLocalFileProtocolHandler(): void {
  protocol.handle('local-file', async (request) => {
    try {
      const filePath = resolveLocalFilePath(request.url)
      if (!filePath) {
        return new Response('Bad Request', { status: 400 })
      }
      if (!isAllowedLocalMediaPath(filePath)) {
        return new Response('Forbidden', { status: 403 })
      }

      let stat
      try {
        stat = await fs.stat(filePath)
      } catch {
        console.error('[local-file] File not found:', filePath, 'from', request.url)
        return new Response('File Not Found', { status: 404 })
      }

      if (!stat.isFile()) {
        return new Response('Not a File', { status: 404 })
      }

      const fileSize = stat.size
      const mimeType = getMimeType(filePath)
      const rangeHeader = request.headers.get('Range') || request.headers.get('range')

      if (rangeHeader) {
        const range = parseRangeHeader(rangeHeader, fileSize)
        if (!range) {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: {
              'Content-Range': `bytes */${fileSize}`,
              'Accept-Ranges': 'bytes'
            }
          })
        }

        const { start, end } = range
        const chunkSize = end - start + 1
        const stream = createReadStream(filePath, { start, end })

        return new Response(nodeStreamToWeb(stream), {
          status: 206,
          headers: {
            'Content-Type': mimeType,
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-cache'
          }
        })
      }

      // Full-file response (images/thumbnails and initial media probes)
      const stream = createReadStream(filePath)
      return new Response(nodeStreamToWeb(stream), {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(fileSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache'
        }
      })
    } catch (err) {
      console.error('[local-file] protocol failed:', err, request.url)
      // Last-resort fallback: try net.fetch(file://) for simple GETs
      try {
        const filePath = resolveLocalFilePath(request.url)
        if (filePath) {
          return net.fetch(pathToFileURL(filePath).href)
        }
      } catch {
        /* ignore */
      }
      return new Response('Internal Error', { status: 500 })
    }
  })
}
