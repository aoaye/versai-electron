import { createRecordingWordTimer } from './recordingWordTimes'
import { openSync, readSync, closeSync } from 'node:fs'
import { getUtilityParentPort, unwrapUtilityMessage } from '../ml/utilityEntryPort'
import { WhisperSecondPassFinalizer } from './whisperSecondPassFinalizer'
import type { CaptionCue } from '../../shared/songModel/prepareLyrics'

// Record actual quiet intervals independently of whether either recognizer heard the words.
function quietBoundaries(samples: Float32Array, offsetMs: number): number[] {
  const energies: number[] = []
  for (let i = 0; i < samples.length; i += 320) {
    let sum = 0
    const end = Math.min(samples.length, i + 320)
    for (let j = i; j < end; j++) sum += samples[j] * samples[j]
    energies.push(Math.sqrt(sum / (end - i)))
  }
  const sorted = [...energies].sort((a, b) => a - b)
  const floor = Math.min(0.025, (sorted[Math.floor(sorted.length * 0.75)] ?? 0) * 0.18)
  const pauses: number[] = []
  let frames = 0
  energies.forEach((rms, index) => {
    if (rms <= floor) {
      frames++
      return
    }
    if (frames >= 12 && index > frames) pauses.push(offsetMs + index * 20)
    frames = 0
  })
  return pauses
}

export function transcribeRecordingPcm(
  file: string,
  modelDir: string,
  timingDir?: string
): CaptionCue[] {
  const recognizer = new WhisperSecondPassFinalizer(modelDir)
  if (!recognizer.isAvailable()) throw new Error('The local English Whisper model is unavailable.')
  const timeWords = timingDir ? createRecordingWordTimer(timingDir) : null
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
      if (text)
        cues.push({
          startMs,
          endMs: offset / 32,
          lines: [text],
          words: timeWords?.(samples, text, startMs),
          pausesMs: quietBoundaries(samples, startMs)
        })
    }
  } finally {
    closeSync(fd)
  }
  return cues
}

const port = getUtilityParentPort()
port?.on('message', (event) => {
  const { samples, file, modelDir, timingDir } = unwrapUtilityMessage<{
    samples?: Float32Array
    file: string
    modelDir: string
    timingDir?: string
  }>(event)
  try {
    if (samples) {
      const recognizer = new WhisperSecondPassFinalizer(modelDir)
      if (!recognizer.isAvailable()) throw new Error('Local English transcription is unavailable.')
      const text = recognizer.transcribe(samples).trim()
      if (!text) throw new Error('No words recognized. Try again or type your question.')
      port.postMessage({ cues: [{ startMs: 0, endMs: samples.length / 16, lines: [text] }] })
      return
    }
    const cues = transcribeRecordingPcm(file, modelDir, timingDir)
    if (!cues.length) throw new Error('Whisper did not recognize any words in this recording.')
    port.postMessage({ cues })
  } catch (error) {
    port.postMessage({
      error: error instanceof Error ? error.message : 'Audio transcription failed.'
    })
  }
})
