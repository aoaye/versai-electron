import { AUDIO_QUEUE_CAPACITY_MS } from '../../shared/audioCapture'
import type { VadEvent } from '../../shared/audioVad'
import {
  type TranscriptionCapabilities,
  type TranscriptionConfig,
  type TranscriptionEngine,
  type TranscriptionHypothesis,
  defaultTranscriptionConfig
} from '../../shared/transcription'
import type { TranscriptionContext } from '../../shared/transcriptionContext'

export type WindowDecoder = {
  readonly id: string
  readonly capabilities?: TranscriptionCapabilities
  decodeWindow: (pcm: Float32Array) => Promise<string>
  stop: () => Promise<void>
  updateContext?: (context: TranscriptionContext) => Promise<void>
}

/**
 * Turns a window decoder into a TranscriptionEngine. VAD events are scheduler
 * inputs — they never become `shouldDecode` on the engine interface.
 */
export class DecodeScheduler implements TranscriptionEngine {
  private config = defaultTranscriptionConfig()
  private buffer = new Float32Array(0)
  private audioTimeMs = 0
  private bufferStartMs = 0
  private decoding = false
  private running = false
  private pending: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<(h: TranscriptionHypothesis) => void>()

  constructor(
    private readonly decoder: WindowDecoder,
    private readonly onDecodeError?: (error: unknown) => void
  ) {}

  get id(): string {
    return this.decoder.id
  }

  get capabilities(): TranscriptionCapabilities {
    return this.decoder.capabilities ?? { languages: ['en'], contextPrompt: false }
  }

  async start(config: TranscriptionConfig): Promise<void> {
    this.config = defaultTranscriptionConfig(config)
    this.buffer = new Float32Array(0)
    this.audioTimeMs = 0
    this.bufferStartMs = 0
    this.decoding = false
    this.running = true
  }

  async updateContext(context: TranscriptionContext): Promise<void> {
    await this.decoder.updateContext?.(context)
  }

  pushAudio(pcm: Float32Array): void {
    if (!this.running || pcm.length === 0) return
    const wasEmpty = this.buffer.length === 0
    const merged = new Float32Array(this.buffer.length + pcm.length)
    merged.set(this.buffer)
    merged.set(pcm, this.buffer.length)
    this.buffer = merged
    const maxSamples = Math.round((AUDIO_QUEUE_CAPACITY_MS / 1000) * this.config.sampleRate) * 2
    if (this.buffer.length > maxSamples) {
      const dropped = this.buffer.length - maxSamples
      this.buffer = this.buffer.subarray(dropped)
      this.bufferStartMs += (dropped / this.config.sampleRate) * 1000
    }
    const durationMs = (pcm.length / this.config.sampleRate) * 1000
    if (wasEmpty) this.bufferStartMs = this.audioTimeMs
    this.audioTimeMs += durationMs
    if (this.config.policy === 'windowed') {
      this.queueFlush('partial')
    }
  }

  notifySpeechEnd(): void {
    if (!this.running) return
    // Windowed live decode still needs a final flush so LocalAgreement-2 can
    // commit the provisional tail after the speaker pauses.
    this.queueFlush('final')
  }

  notifyVad(event: VadEvent): void {
    if (event.type === 'speechEnd') this.notifySpeechEnd()
  }

  onHypothesis(cb: (hypothesis: TranscriptionHypothesis) => void): () => void {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  async stop(): Promise<void> {
    this.running = false
    await this.pending.catch(() => undefined)
    if (this.buffer.length > 0) {
      try {
        await this.flush('final')
      } catch (error: unknown) {
        this.onDecodeError?.(error)
      }
    }
    this.resetBuffer()
    this.listeners.clear()
    await this.decoder.stop()
  }

  resetBuffer(): void {
    this.buffer = new Float32Array(0)
    this.bufferStartMs = this.audioTimeMs
  }

  private queueFlush(kind: TranscriptionHypothesis['kind']): void {
    this.pending = this.pending
      .catch(() => undefined)
      .then(() => this.flush(kind))
      .catch((error: unknown) => {
        this.onDecodeError?.(error)
      })
  }

  private async flush(kind: TranscriptionHypothesis['kind']): Promise<void> {
    if (this.decoding) return
    const windowSamples = Math.round((this.config.windowMs / 1000) * this.config.sampleRate)
    const minSamples = Math.round((this.config.minWindowMs / 1000) * this.config.sampleRate)
    const hopSamples = Math.max(1, Math.round((this.config.hopMs / 1000) * this.config.sampleRate))

    if (this.config.policy === 'vad-gated-decode-once') {
      if (this.buffer.length < minSamples) {
        this.buffer = new Float32Array(0)
        return
      }
      const cap = Math.round((2000 / 1000) * this.config.sampleRate)
      const slice =
        this.buffer.length > cap ? this.buffer.subarray(this.buffer.length - cap) : this.buffer
      await this.emitDecoded(slice, kind)
      this.buffer = new Float32Array(0)
      return
    }

    while (this.buffer.length >= Math.max(windowSamples, minSamples)) {
      const window = this.buffer.slice(0, windowSamples)
      const hop = Math.min(hopSamples, this.buffer.length)
      this.buffer = this.buffer.subarray(hop)
      this.bufferStartMs += (hop / this.config.sampleRate) * 1000
      await this.emitDecoded(window, kind)
    }
    if (kind === 'final' && this.buffer.length >= minSamples) {
      await this.emitDecoded(this.buffer, 'final')
      this.buffer = new Float32Array(0)
    }
  }

  private async emitDecoded(
    pcm: Float32Array,
    kind: TranscriptionHypothesis['kind']
  ): Promise<void> {
    this.decoding = true
    try {
      const copy = pcm.slice()
      const text = await this.decoder.decodeWindow(copy)
      if (!text) return
      const windowEndMs = this.bufferStartMs + (copy.length / this.config.sampleRate) * 1000
      const hypothesis: TranscriptionHypothesis = {
        text,
        kind,
        audioTimeMs: windowEndMs,
        wallTimeMs: Date.now(),
        backendId: this.decoder.id
      }
      for (const listener of this.listeners) {
        listener(hypothesis)
      }
    } finally {
      this.decoding = false
    }
  }
}
