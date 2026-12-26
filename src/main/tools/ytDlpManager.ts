import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { YtDlpSource, YtDlpStatus } from '../../shared/recordingLink'

export type { YtDlpSource, YtDlpStatus }

const run = promisify(execFile)

const DEFAULT_RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
const CHECKSUM_FILE = 'SHA2-256SUMS'
const PROBE_TIMEOUT_MS = 4000
const DOWNLOAD_TIMEOUT_MS = 120_000

let activeMutation: Promise<YtDlpStatus> | null = null

export interface YtDlpManagerOptions {
  toolsDir?: string
  platform?: NodeJS.Platform
  releaseBaseUrl?: string
  fetchImpl?: typeof fetch
  signal?: AbortSignal
}

export function getYtDlpAssetName(platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return 'yt-dlp.exe'
  if (platform === 'darwin') return 'yt-dlp_macos'
  return 'yt-dlp'
}

export function getManagedYtDlpBinaryName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
}

export function defaultToolsDir(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { app?: { getPath?: (name: string) => string } }
    if (electron.app?.getPath) {
      return path.join(electron.app.getPath('userData'), 'tools')
    }
  } catch {
    // Running outside Electron main (e.g. unit tests or utility worker).
  }
  return path.join(process.cwd(), '.versai-tools')
}

export function getManagedYtDlpPath(
  toolsDir: string = defaultToolsDir(),
  platform: NodeJS.Platform = process.platform
): string {
  return path.join(toolsDir, getManagedYtDlpBinaryName(platform))
}

/** Prefer the VersAI-managed binary in `<userData>/tools/`, falling back to `yt-dlp` on PATH. */
export function resolveYtDlpPath(options?: {
  toolsDir?: string
  platform?: NodeJS.Platform
}): string {
  const managed = getManagedYtDlpPath(options?.toolsDir, options?.platform)
  if (existsSync(managed)) return managed
  return 'yt-dlp'
}

export function parseSha256Sums(manifestText: string, assetName: string): string | null {
  for (const rawLine of manifestText.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line)
    if (!match) continue
    const [, digest, fileName] = match
    if (fileName.trim() === assetName) {
      return digest.toLowerCase()
    }
  }
  return null
}

async function probeBinaryVersion(binaryPath: string): Promise<string | null> {
  try {
    const { stdout } = await run(binaryPath, ['--version'], {
      timeout: PROBE_TIMEOUT_MS,
      windowsHide: true
    })
    const version = stdout.trim().split(/\r?\n/)[0]?.trim()
    return version || null
  } catch {
    return null
  }
}

export async function getYtDlpStatus(options?: {
  toolsDir?: string
  platform?: NodeJS.Platform
}): Promise<YtDlpStatus> {
  const managedPath = getManagedYtDlpPath(options?.toolsDir, options?.platform)
  if (existsSync(managedPath)) {
    const [version, stat] = await Promise.all([
      probeBinaryVersion(managedPath),
      fs.stat(managedPath).catch(() => null)
    ])
    if (version) {
      return {
        installed: true,
        source: 'managed',
        path: managedPath,
        version,
        bytes: stat?.size ?? 0
      }
    }
  }

  const systemVersion = await probeBinaryVersion('yt-dlp')
  if (systemVersion) {
    return {
      installed: true,
      source: 'system',
      path: 'yt-dlp',
      version: systemVersion,
      bytes: 0
    }
  }

  return {
    installed: false,
    source: 'none',
    path: null,
    version: null,
    bytes: 0
  }
}

export async function installYtDlp(options: YtDlpManagerOptions = {}): Promise<YtDlpStatus> {
  if (activeMutation) {
    throw new Error('Another yt-dlp install or removal is already in progress.')
  }
  const task = performInstallYtDlp(options)
  activeMutation = task
  try {
    return await task
  } finally {
    if (activeMutation === task) activeMutation = null
  }
}

async function performInstallYtDlp(options: YtDlpManagerOptions = {}): Promise<YtDlpStatus> {
  const platform = options.platform ?? process.platform
  const toolsDir = options.toolsDir ?? defaultToolsDir()
  const baseUrl = (options.releaseBaseUrl ?? DEFAULT_RELEASE_BASE).replace(/\/+$/, '')
  const fetchFn = options.fetchImpl ?? fetch
  const assetName = getYtDlpAssetName(platform)
  const destPath = getManagedYtDlpPath(toolsDir, platform)
  const tmpPath = `${destPath}.${randomUUID()}.tmp`

  await fs.mkdir(toolsDir, { recursive: true })

  const timeoutController = new AbortController()
  const timer = setTimeout(() => timeoutController.abort(), DOWNLOAD_TIMEOUT_MS)
  const combinedSignal = options.signal
    ? AbortSignal.any([options.signal, timeoutController.signal])
    : timeoutController.signal

  try {
    const checksumRes = await fetchFn(`${baseUrl}/${CHECKSUM_FILE}`, { signal: combinedSignal })
    if (!checksumRes.ok) {
      throw new Error(`Could not download yt-dlp checksums (HTTP ${checksumRes.status}).`)
    }
    const checksumText = await checksumRes.text()
    const expectedHash = parseSha256Sums(checksumText, assetName)
    if (!expectedHash) {
      throw new Error(`No SHA-256 checksum entry found for ${assetName}.`)
    }

    const binRes = await fetchFn(`${baseUrl}/${assetName}`, { signal: combinedSignal })
    if (!binRes.ok) {
      throw new Error(`Could not download ${assetName} (HTTP ${binRes.status}).`)
    }
    const arrayBuffer = await binRes.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const actualHash = createHash('sha256').update(buffer).digest('hex').toLowerCase()
    if (actualHash !== expectedHash) {
      throw new Error('Downloaded yt-dlp binary failed SHA-256 integrity verification.')
    }

    await fs.writeFile(tmpPath, buffer)
    if (platform !== 'win32') {
      await fs.chmod(tmpPath, 0o755)
    }
    const probedVersion = await probeBinaryVersion(tmpPath)
    if (!probedVersion && !options.fetchImpl) {
      throw new Error('Downloaded yt-dlp binary failed to execute on this system.')
    }
    await fs.rename(tmpPath, destPath)

    return {
      installed: true,
      source: 'managed',
      path: destPath,
      version: probedVersion,
      bytes: buffer.byteLength
    }
  } catch (error) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined)
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function removeYtDlp(options?: {
  toolsDir?: string
  platform?: NodeJS.Platform
}): Promise<YtDlpStatus> {
  if (activeMutation) {
    throw new Error('Another yt-dlp install or removal is already in progress.')
  }
  const task = (async (): Promise<YtDlpStatus> => {
    const managedPath = getManagedYtDlpPath(options?.toolsDir, options?.platform)
    await fs.rm(managedPath, { force: true })
    return getYtDlpStatus(options)
  })()
  activeMutation = task
  try {
    return await task
  } finally {
    if (activeMutation === task) activeMutation = null
  }
}
