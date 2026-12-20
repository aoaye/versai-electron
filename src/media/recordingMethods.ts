import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveFfmpegPath } from './ffmpegService'
import type { RecordingLyrics } from '../shared/songModel/prepareLyrics'

export async function recordingTools(): Promise<{
  youtube: boolean
  ocr: boolean
  ffmpeg: boolean
}> {
  const run = promisify(execFile)
  const options = { timeout: 4000, windowsHide: true }
  const [youtube, ocr, ffmpeg] = await Promise.all([
    run('yt-dlp', ['--version'], options).then(
      () => true,
      () => false
    ),
    run('tesseract', ['--list-langs'], options).then(
      ({ stdout }) => /^eng\s*$/m.test(stdout),
      () => false
    ),
    resolveFfmpegPath().then(Boolean, () => false)
  ])
  return { youtube, ocr, ffmpeg }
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
