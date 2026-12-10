import { randomUUID } from 'node:crypto'
import {
  MIN_SECOND_PASS_SAMPLES,
  type WhisperSecondPassFinalizer
} from '../../src/main/transcription/whisperSecondPassFinalizer'
import { AUDIO_SAMPLE_RATE } from '../../src/shared/audioCapture'
import type {
  TranscriptionAudioFrameTiming,
  TranscriptionEngine,
  TranscriptionHypothesis
} from '../../src/shared/transcription'

export const WHISPER_REPLAY_WINDOW_MS = 12_000
const MAX_WINDOW_SAMPLES = (WHISPER_REPLAY_WINDOW_MS * AUDIO_SAMPLE_RATE) / 1000

/** Decode the growing VAD span at each hop and commit on a pause or the window cap. */
export class WhisperOnlyReplayEngine implements TranscriptionEngine {
  readonly id = 'whisper-only-replay'
  readonly capabilities = { languages: ['en'], contextPrompt: false }
  private readonly listeners = new Set<(event: TranscriptionHypothesis) => void>()
  private readonly window = new Float32Array(MAX_WINDOW_SAMPLES)
  private readonly hopSamples: number
  private samples = 0
  private decodedSamples = 0
  private startMs = 0
  private capturedStartMs?: number
  private utteranceId = ''
  private lastText = ''
  private revision = 0

  constructor(
    private readonly decoder: Pick<WhisperSecondPassFinalizer, 'isAvailable' | 'transcribe'>,
    private readonly hopMs: number
  ) {
    this.hopSamples = Math.round((AUDIO_SAMPLE_RATE * hopMs) / 1000)
    if (!Number.isFinite(this.hopSamples) || this.hopSamples < MIN_SECOND_PASS_SAMPLES) {
      throw new Error('Whisper hop must be at least 250 ms')
    }
  }

  async start(): Promise<void> {
    this.resetBuffer()
    if (!this.decoder.isAvailable()) throw new Error('Whisper decoder is unavailable')
  }

  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    let offset = 0
    while (offset < pcm.length) {
      if (!this.samples) {
        this.startMs = (timing?.audioStartMs ?? 0) + (1000 * offset) / AUDIO_SAMPLE_RATE
        this.capturedStartMs =
          timing?.capturedStartMs === undefined
            ? undefined
            : timing.capturedStartMs + (1000 * offset) / AUDIO_SAMPLE_RATE
        this.utteranceId = randomUUID()
      }
      const count = Math.min(pcm.length - offset, MAX_WINDOW_SAMPLES - this.samples)
      this.window.set(pcm.subarray(offset, offset + count), this.samples)
      this.samples += count
      offset += count
      if (this.samples === MAX_WINDOW_SAMPLES) this.notifySpeechEnd()
      else if (this.samples - this.decodedSamples >= this.hopSamples) this.decode('partial')
    }
  }

  notifySpeechEnd(): void {
    if (this.samples >= MIN_SECOND_PASS_SAMPLES) this.decode('final')
    this.resetBuffer()
  }

  resetBuffer(): void {
    this.samples = 0
    this.decodedSamples = 0
    this.lastText = ''
    this.revision = 0
  }

  onHypothesis(listener: (event: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async stop(): Promise<void> {
    this.resetBuffer()
  }

  private decode(kind: 'partial' | 'final'): void {
    const text =
      this.decodedSamples === this.samples
        ? this.lastText
        : this.decoder.transcribe(this.window.subarray(0, this.samples))
    this.decodedSamples = this.samples
    if (kind === 'partial' && text === this.lastText) return
    this.lastText = text
    const durationMs = (1000 * this.samples) / AUDIO_SAMPLE_RATE
    const endMs = this.startMs + durationMs
    for (const listener of this.listeners) {
      listener({
        text,
        kind,
        utteranceId: this.utteranceId,
        revision: ++this.revision,
        capturedStartMs: this.capturedStartMs,
        capturedEndMs:
          this.capturedStartMs === undefined ? undefined : this.capturedStartMs + durationMs,
        audioTimeMs: endMs,
        wallTimeMs: Date.now(),
        backendId: this.id,
        profileId: `${this.id}-${this.hopMs}`,
        hypothesisContract: 'streaming-incremental',
        windowStartMs: this.startMs,
        windowEndMs: endMs,
        hopMs: this.hopMs
      })
    }
  }
}
