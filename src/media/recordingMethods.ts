import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveFfmpegPath } from './ffmpegService'
import { probeBundledOcr } from './ocrService'
import { getYtDlpStatus } from '../main/tools/ytDlpManager'
import type { RecordingLyrics } from '../shared/songModel/prepareLyrics'

import { ocrSetup, type RecordingTools } from '../shared/recordingLink'

export async function probeOcr(signal?: AbortSignal): Promise<RecordingTools['ocrStatus']> {
  if (probeBundledOcr() === 'ready') return 'ready'
  try {
    const { stdout } = await promisify(execFile)('tesseract', ['--list-langs'], {
      signal,
      timeout: 4000,
      windowsHide: true
    })
    return /^eng\s*$/m.test(stdout) ? 'ready' : 'english'
  } catch (err) {
    signal?.throwIfAborted()
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'failed'
  }
}
export async function requireEnglishOcr(signal?: AbortSignal): Promise<void> {
  const message = ocrSetup(await probeOcr(signal))
  if (message) throw Error(message)
}
export async function recordingTools(): Promise<RecordingTools> {
  const [ytStatus, ocr, ffmpeg] = await Promise.all([
    getYtDlpStatus().catch(() => ({
      installed: false,
      source: 'none' as const,
      path: null,
      version: null,
      bytes: 0
    })),
    probeOcr(),
    resolveFfmpegPath().then(Boolean, () => false)
  ])
  return {
    youtube: ytStatus.installed,
    youtubeSource: ytStatus.source,
    youtubeVersion: ytStatus.version,
    youtubeBytes: ytStatus.bytes,
    ocr: ocr === 'ready',
    ocrStatus: ocr,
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
