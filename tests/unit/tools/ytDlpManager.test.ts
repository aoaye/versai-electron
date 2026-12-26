import { createHash } from 'node:crypto'
import { existsSync, promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  getManagedYtDlpPath,
  getYtDlpAssetName,
  installYtDlp,
  parseSha256Sums,
  removeYtDlp,
  resolveYtDlpPath
} from '../../../src/main/tools/ytDlpManager'

describe('VRS-473 ytDlpManager', () => {
  let toolsDir: string

  beforeEach(async () => {
    toolsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'versai-ytdlp-test-'))
  })

  afterEach(async () => {
    await fs.rm(toolsDir, { recursive: true, force: true })
  })

  it('parses official SHA2-256SUMS entries strictly by asset name', () => {
    const validHash = 'a'.repeat(64)
    const manifest = [
      `${'b'.repeat(64)}  yt-dlp`,
      `${validHash}  yt-dlp.exe`,
      `not-a-hash  yt-dlp_macos`
    ].join('\n')

    expect(parseSha256Sums(manifest, 'yt-dlp.exe')).toBe(validHash)
    expect(parseSha256Sums(manifest, 'yt-dlp_macos')).toBeNull()
    expect(parseSha256Sums(manifest, 'missing-asset')).toBeNull()
  })

  it('prefers managed binary over system PATH and falls back to yt-dlp when absent', async () => {
    expect(resolveYtDlpPath({ toolsDir, platform: 'win32' })).toBe('yt-dlp')

    const managed = getManagedYtDlpPath(toolsDir, 'win32')
    await fs.writeFile(managed, 'binary')
    expect(resolveYtDlpPath({ toolsDir, platform: 'win32' })).toBe(managed)

    await removeYtDlp({ toolsDir, platform: 'win32' })
    expect(resolveYtDlpPath({ toolsDir, platform: 'win32' })).toBe('yt-dlp')
  })

  it('verifies SHA-256 on install and leaves any existing working binary intact on mismatch', async () => {
    const platform: NodeJS.Platform = 'linux'
    const assetName = getYtDlpAssetName(platform)
    const dest = getManagedYtDlpPath(toolsDir, platform)
    const goodPayload = Buffer.from('#!/bin/sh\necho 2026.12.01\n')
    const goodHash = createHash('sha256').update(goodPayload).digest('hex')

    const goodFetch = jest.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/SHA2-256SUMS')) {
        return new Response(`${goodHash}  ${assetName}\n`, { status: 200 })
      }
      return new Response(goodPayload, { status: 200 })
    }) as unknown as typeof fetch

    const installed = await installYtDlp({
      toolsDir,
      platform,
      releaseBaseUrl: 'https://example.test/releases',
      fetchImpl: goodFetch
    })
    expect(installed.source).toBe('managed')
    expect(installed.bytes).toBe(goodPayload.byteLength)
    expect(existsSync(dest)).toBe(true)

    // Corrupted update must fail and keep the previous binary intact.
    const badFetch = jest.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('/SHA2-256SUMS')) {
        return new Response(`${goodHash}  ${assetName}\n`, { status: 200 })
      }
      return new Response(Buffer.from('corrupted-bytes'), { status: 200 })
    }) as unknown as typeof fetch

    await expect(
      installYtDlp({
        toolsDir,
        platform,
        releaseBaseUrl: 'https://example.test/releases',
        fetchImpl: badFetch
      })
    ).rejects.toThrow(/SHA-256/)

    expect(await fs.readFile(dest)).toEqual(goodPayload)
    expect((await fs.readdir(toolsDir)).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })
})
