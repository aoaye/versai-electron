import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveFfmpegPath } from './ffmpegService'
import { probeBundledOcr } from './ocrService'
import { getYtDlpStatus } from '../main/tools/ytDlpManager'
import type { RecordingLyrics } from '../shared/songModel/prepareLyrics'

import { ocrSetup, type OcrSource, type RecordingTools } from '../shared/recordingLink'

async function probeOcrWithSource(
  signal?: AbortSignal
): Promise<{ status: RecordingTools['ocrStatus']; source: OcrSource }> {
  if (probeBundledOcr() === 'ready') return { status: 'ready', source: 'bundled' }
  try {
    const { stdout } = await promisify(execFile)('tesseract', ['--list-langs'], {
      signal,
      timeout: 4000,
      windowsHide: true
    })
    return /^eng\s*$/m.test(stdout)
      ? { status: 'ready', source: 'system' }
      : { status: 'english', source: 'system' }
  } catch (err) {
    signal?.throwIfAborted()
    return (err as NodeJS.ErrnoException).code === 'ENOENT'
      ? { status: 'missing', source: 'none' }
      : { status: 'failed', source: 'none' }
  }
}

export async function probeOcr(signal?: AbortSignal): Promise<RecordingTools['ocrStatus']> {
  return (await probeOcrWithSource(signal)).status
}
export async function requireEnglishOcr(signal?: AbortSignal): Promise<void> {
  const message = ocrSetup(await probeOcr(signal))
  if (message) throw Error(message)
}
export async function recordingTools(): Promise<RecordingTools> {
  const [ytStatus, ocrProbe, ffmpeg] = await Promise.all([
    getYtDlpStatus().catch(() => ({
      installed: false,
      source: 'none' as const,
      path: null,
      version: null,
      bytes: 0
    })),
    probeOcrWithSource(),
    resolveFfmpegPath().then(Boolean, () => false)
  ])
  return {
    youtube: ytStatus.installed,
    youtubeSource: ytStatus.source,
    youtubeVersion: ytStatus.version,
    youtubeBytes: ytStatus.bytes,
    ocr: ocrProbe.status === 'ready',
    ocrSource: ocrProbe.source,
    ocrStatus: ocrProbe.status,
    ffmpeg
  }
}
export type Reader = 'captions' | 'ocr' | 'audio'
export async function extractFirst(
  methods: Reader[],
  signal: AbortSignal,
  read: (method: Reader) => Promise<RecordingLyrics>
): Promise<RecordingLyrics> {
  const reasons: string[] = []
  for (const method of methods) {
    signal.throwIfAborted()
    try {
      const result = await read(method)
      signal.throwIfAborted()
      if (result.cues.some((c) => c.lines.some((l) => l.trim()))) return result
      reasons.push(method + ' returned no words.')
    } catch (err) {
      signal.throwIfAborted()
      reasons.push(err instanceof Error ? err.message : 'Could not extract ' + method)
    }
  }
  throw Error(reasons.join(' '))
}
