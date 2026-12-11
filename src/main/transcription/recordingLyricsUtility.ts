import { openSync, readSync, closeSync } from 'node:fs'
import { getUtilityParentPort, unwrapUtilityMessage } from '../ml/utilityEntryPort'
import { WhisperSecondPassFinalizer } from './whisperSecondPassFinalizer'
import type { CaptionCue } from '../../shared/songModel/prepareLyrics'

export function transcribeRecordingPcm(file: string, modelDir: string): CaptionCue[] {
  const recognizer = new WhisperSecondPassFinalizer(modelDir)
  if (!recognizer.isAvailable()) throw new Error('The local English Whisper model is unavailable.')
  const cues: CaptionCue[] = []
  const sampleRate = 16000
  const buffer = Buffer.alloc(sampleRate * 15 * 2)
  const fd = openSync(file, 'r')
  try {
    let offset = 0
    for (;;) {
      const length = readSync(fd, buffer, 0, buffer.length, offset)
      if (!length) break
      const samples = Float32Array.from(
        new Int16Array(buffer.buffer, buffer.byteOffset, Math.floor(length / 2)),
        (v) => v / 32768
      )
      const text = recognizer.transcribe(samples, sampleRate).trim()
      const startMs = offset / 32
      offset += length
      if (text) cues.push({ startMs, endMs: offset / 32, lines: [text] })
    }
  } finally {
    closeSync(fd)
  }
  return cues
}

const port = getUtilityParentPort()
port?.on('message', (event) => {
  const { file, modelDir } = unwrapUtilityMessage<{ file: string; modelDir: string }>(event)
  try {
    const cues = transcribeRecordingPcm(file, modelDir)
    if (!cues.length) throw new Error('Whisper did not recognize any words in this recording.')
    port.postMessage({ cues })
  } catch (error) {
    port.postMessage({
      error: error instanceof Error ? error.message : 'Audio transcription failed.'
    })
  }
})
