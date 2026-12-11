import { resolveZipformerModelDir } from './sherpaZipformerEngine'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { app } from 'electron'
import { resolveFfmpegPath } from '../../media/ffmpegService'
import type { CaptionCue, RecordingLyrics } from '../../shared/songModel/prepareLyrics'
import { resolveWhisperSecondPassModelDir } from './whisperSecondPassFinalizer'
import { getElectronUtilityFork, resolveUtilityModulePath } from '../ml/utilityProcessHost'

export async function recordingAudioLyrics(
  file: string,
  signal: AbortSignal
): Promise<RecordingLyrics> {
  const modelDir = resolveWhisperSecondPassModelDir(app.getAppPath())
  if (!modelDir) throw new Error('The English Whisper model is unavailable on this machine.')
  const ffmpeg = await resolveFfmpegPath()
  if (!ffmpeg) throw new Error('FFmpeg is required for audio import.')
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'versai-audio-lyrics-'))
  try {
    const pcm = path.join(dir, 'source.pcm')
    await promisify(execFile)(
      ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'file,pipe',
        '-format_whitelist',
        'mov,matroska,webm,wav,mp3,ogg,flac,aiff,aac',
        '-i',
        file,
        '-map',
        '0:a:0',
        '-vn',
        '-t',
        '601',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-f',
        's16le',
        pcm
      ],
      { signal, timeout: 120000, maxBuffer: 16384 }
    )
    if ((await fs.stat(pcm)).size > 600 * 32000)
      throw new Error('Select up to ten minutes of audio.')
    signal.throwIfAborted()
    const modulePath = resolveUtilityModulePath(__dirname, 'recordingLyricsUtility.js')
    const fork = getElectronUtilityFork(modulePath)
    if (!fork) throw new Error('The transcription worker is unavailable.')
    const child = fork(modulePath)
    const timeout = AbortSignal.timeout(600000)
    const stop = AbortSignal.any([signal, timeout])
    let onAbort: () => void = () => {}
    try {
      const cues = await new Promise<CaptionCue[]>((resolve, reject) => {
        onAbort = () => reject(new Error('Audio transcription was canceled or timed out.'))
        stop.addEventListener('abort', onAbort, { once: true })
        if (stop.aborted) {
          onAbort()
          return
        }
        child.on('error', reject)
        child.on('exit', () => reject(new Error('The transcription worker stopped.')))
        child.on('message', (value) => {
          const result = value as { cues?: CaptionCue[]; error?: string }
          if (result.cues?.length) resolve(result.cues)
          else reject(new Error(result.error ?? 'No recognized lyrics.'))
        })
        child.postMessage({
          file: pcm,
          modelDir,
          timingDir: resolveZipformerModelDir(undefined, app.getAppPath()) ?? undefined
        })
      })
      return {
        source: 'Audio transcript (English Whisper, 15-second segments; review sung words)',
        cues
      }
    } finally {
      stop.removeEventListener('abort', onAbort)
      child.kill()
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
