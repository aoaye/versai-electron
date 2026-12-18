/**
 * Loopback HTTP origin for the packaged renderer (VRS-195).
 *
 * Dockview pop-outs require same-origin http(s). Custom schemes fail validation.
 */

import { createServer, type Server } from 'http'
import { promises as fs } from 'fs'
import { join, extname, normalize } from 'path'
import { is } from '@electron-toolkit/utils'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm'
}

let server: Server | null = null
let cachedOrigin: string | null = null

function devRendererOrigin(): string | null {
  const url = process.env['ELECTRON_RENDERER_URL']
  return url ? url.replace(/\/$/, '') : null
}

function rendererRoot(): string {
  return join(__dirname, '../renderer')
}

async function readRendererFile(pathname: string): Promise<{ body: Buffer; mime: string } | null> {
  const root = rendererRoot()
  const safe = normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '')
  const rel = safe === '/' || safe === '\\' ? 'index.html' : safe.replace(/^\/+/, '')
  const filePath = join(root, rel)
  if (!filePath.startsWith(root)) return null
  try {
    const body = await fs.readFile(filePath)
    const mime = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
    return { body, mime }
  } catch {
    if (!rel.includes('.')) {
      try {
        const fallback = join(root, 'index.html')
        const body = await fs.readFile(fallback)
        return { body, mime: 'text/html; charset=utf-8' }
      } catch {
        return null
      }
    }
    return null
  }
}

export async function ensureRendererOrigin(): Promise<string> {
  const dev = devRendererOrigin()
  if (dev) return dev
  if (cachedOrigin) return cachedOrigin

  server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', cachedOrigin ?? 'http://127.0.0.1')
      const file = await readRendererFile(url.pathname)
      if (!file) {
        res.statusCode = 404
        res.end('Not Found')
        return
      }
      res.statusCode = 200
      res.setHeader('Content-Type', file.mime)
      res.setHeader('Cache-Control', 'no-cache')
      res.end(file.body)
    } catch (err) {
      console.error('[renderer-origin] request failed:', err)
      res.statusCode = 500
      res.end('Internal Error')
    }
  })

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject)
    server!.listen(0, '127.0.0.1', () => resolve())
  })

  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  cachedOrigin = `http://127.0.0.1:${port}`
  return cachedOrigin
}

export function getRendererOriginSync(): string | null {
  return devRendererOrigin() ?? cachedOrigin
}

export function getRendererIndexUrl(): string {
  const origin = getRendererOriginSync()
  if (!origin) throw new Error('Renderer origin not started')
  return `${origin}/index.html`
}

export function getWorkspacePopoutUrl(): string {
  const origin = getRendererOriginSync()
  if (!origin) throw new Error('Renderer origin not started')
  return `${origin}/popout.html`
}

export async function stopRendererOrigin(): Promise<void> {
  if (!server) return
  const s = server
  server = null
  cachedOrigin = null
  await new Promise<void>((resolve) => {
    s.close(() => resolve())
  })
}

/** True when packaged prod uses the loopback server (not dev HMR URL). */
export function usesPackagedRendererOrigin(): boolean {
  return !is.dev && cachedOrigin !== null
}
