import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import { pcm16ToFloat32 } from '../../shared/audioPcm'
import type { TranscriptWindow } from '../../shared/lyricTracking/evidence/types'
import type { TranscriptionAudioFrameTiming } from '../../shared/transcription'

export interface WorshipFollowDecoder {
  isAvailable(): boolean
  transcribe(samples: Float32Array, sampleRate?: number, signal?: AbortSignal): Promise<string>
  dispose?(): void
}

export interface WorshipFollowFeedStats {
  windowsDecoded: number
  windowsSkippedBusy: number
  lastDecodeMs: number
  lastRtf: number
}

export interface WorshipFollowFeedOptions {
  /** Direct decoder instance or lazy factory resolved when the first hop triggers. */
  decoder?: WorshipFollowDecoder | null
  createDecoder?: () => WorshipFollowDecoder | null
  /** Optional fast availability check so start() does not load ONNX models synchronously. */
  isAvailable?: () => boolean
  sampleRate?: number
  windowMs?: number
  hopMs?: number
  minBufferMs?: number
  onWindow?: (window: TranscriptWindow) => void
  onError?: (error: unknown) => void
  onUnavailable?: () => void
}

/**
 * Rolling 5 s / 2.5 s raw-PCM Parakeet feed for live worship tracking (VRS-352).
 * Busy hops are skipped immediately so offline decodes never build a queue backlog.
 */
export class WorshipFollowFeed {
  private readonly sampleRate: number
  private readonly windowSamples: number
  private readonly hopSamples: number
  private readonly minBufferSamples: number
  private readonly onWindow?: (window: TranscriptWindow) => void
  private readonly onError?: (error: unknown) => void
  private readonly onUnavailable?: () => void
  private readonly createDecoder?: () => WorshipFollowDecoder | null
  private readonly checkAvailable?: () => boolean

  private decoder: WorshipFollowDecoder | null | undefined
  private decoderResolved = false
  private active = false
  private inFlight = false
  private generation = 0
  private activeAbort: AbortController | null = null

  private ring: Float32Array
  private ringCount = 0
  private ringWrite = 0
  private samplesSinceHop = 0
  private totalSamples = 0
  private lastTimingMs = 0

  private windowsDecoded = 0
  private windowsSkippedBusy = 0
  private lastDecodeMs = 0
  private lastRtf = 0

  constructor(options: WorshipFollowFeedOptions = {}) {
    this.sampleRate = options.sampleRate ?? AUDIO_SAMPLE_RATE
    const windowMs = options.windowMs ?? 5000
    const hopMs = options.hopMs ?? 2500
    const minBufferMs = options.minBufferMs ?? hopMs
    this.windowSamples = Math.max(1, Math.round((windowMs * this.sampleRate) / 1000))
    this.hopSamples = Math.max(1, Math.round((hopMs * this.sampleRate) / 1000))
    this.minBufferSamples = Math.max(1, Math.round((minBufferMs * this.sampleRate) / 1000))
    this.ring = new Float32Array(this.windowSamples)
    this.onWindow = options.onWindow
    this.onError = options.onError
    this.onUnavailable = options.onUnavailable
    this.createDecoder = options.createDecoder
    this.checkAvailable = options.isAvailable
    if (options.decoder !== undefined) {
      this.decoder = options.decoder
      this.decoderResolved = true
    }
  }

  private ensureDecoder(): WorshipFollowDecoder | null {
    if (!this.decoderResolved) {
      this.decoderResolved = true
      this.decoder = this.createDecoder ? this.createDecoder() : null
    }
    return this.decoder ?? null
  }

  isDecoderAvailable(): boolean {
    const decoder = this.ensureDecoder()
    return Boolean(decoder && decoder.isAvailable())
  }

  isActive(): boolean {
    return this.active
  }

  isDecoding(): boolean {
    return this.inFlight
  }

  getStats(): WorshipFollowFeedStats {
    return {
      windowsDecoded: this.windowsDecoded,
      windowsSkippedBusy: this.windowsSkippedBusy,
      lastDecodeMs: this.lastDecodeMs,
      lastRtf: this.lastRtf
    }
  }

  start(): boolean {
    if (this.active) {
      this.reset()
      return true
    }
    const ready = this.checkAvailable ? this.checkAvailable() : this.isDecoderAvailable()
    if (!ready) return false
    this.resetBuffers()
    this.active = true
    return true
  }

  stop(): void {
    this.active = false
    this.generation += 1
    this.activeAbort?.abort()
    this.activeAbort = null
    this.inFlight = false
    this.resetBuffers()
  }

  reset(): void {
    this.generation += 1
    this.activeAbort?.abort()
    this.activeAbort = null
    this.inFlight = false
    this.resetBuffers()
  }

  dispose(): void {
    this.stop()
    this.decoder?.dispose?.()
    this.decoder = null
    this.decoderResolved = false
  }

  pushPcm16(pcm16: Int16Array, timing?: TranscriptionAudioFrameTiming): void {
    if (!this.active || !pcm16.length) return
    this.pushFloat32(pcm16ToFloat32(pcm16), timing)
  }

  pushFloat32(samples: Float32Array, timing?: TranscriptionAudioFrameTiming): void {
    if (!this.active || !samples.length) return
    const decoder = this.ensureDecoder()
    if (!decoder || !decoder.isAvailable()) {
      decoder?.dispose?.()
      this.decoder = null
      this.decoderResolved = false
      this.stop()
      this.onUnavailable?.()
      return
    }

    this.appendRing(samples)
    this.totalSamples += samples.length
    this.samplesSinceHop += samples.length
    this.lastTimingMs =
      timing?.audioStartMs ??
      timing?.capturedStartMs ??
      Math.round((this.totalSamples * 1000) / this.sampleRate)

    if (this.ringCount < this.minBufferSamples) return
    if (this.samplesSinceHop < this.hopSamples) return

    while (this.samplesSinceHop >= this.hopSamples) {
      this.samplesSinceHop -= this.hopSamples
    }

    if (this.inFlight) {
      this.windowsSkippedBusy += 1
      return
    }

    const snapshot = this.snapshotRing()
    const tMs = this.lastTimingMs
    const generation = this.generation
    const abort = new AbortController()
    this.activeAbort = abort
    this.inFlight = true

    const startedMs = performance.now()
    void decoder
      .transcribe(snapshot, this.sampleRate, abort.signal)
      .then((rawText) => {
        if (!this.active || generation !== this.generation || abort.signal.aborted) return
        const elapsedMs = Math.max(0, performance.now() - startedMs)
        const audioDurationMs = (snapshot.length * 1000) / this.sampleRate
        this.windowsDecoded += 1
        this.lastDecodeMs = elapsedMs
        this.lastRtf = audioDurationMs > 0 ? elapsedMs / audioDurationMs : 0
        const committedText = rawText.trim()
        if (!committedText) return
        this.onWindow?.({
          committedText,
          provisionalTail: '',
          tMs
        })
      })
      .catch((error) => {
        if (!this.active || generation !== this.generation || abort.signal.aborted) return
        this.onError?.(error)
      })
      .finally(() => {
        if (generation === this.generation) {
          this.inFlight = false
          if (this.activeAbort === abort) {
            this.activeAbort = null
          }
        }
      })
  }

  private resetBuffers(): void {
    this.ring.fill(0)
    this.ringCount = 0
    this.ringWrite = 0
    this.samplesSinceHop = 0
    this.totalSamples = 0
    this.lastTimingMs = 0
  }

  private appendRing(samples: Float32Array): void {
    if (samples.length >= this.windowSamples) {
      this.ring.set(samples.subarray(samples.length - this.windowSamples), 0)
      this.ringWrite = 0
      this.ringCount = this.windowSamples
      return
    }
    const firstPart = Math.min(samples.length, this.windowSamples - this.ringWrite)
    this.ring.set(samples.subarray(0, firstPart), this.ringWrite)
    const remainder = samples.length - firstPart
    if (remainder > 0) {
      this.ring.set(samples.subarray(firstPart), 0)
    }
    this.ringWrite = (this.ringWrite + samples.length) % this.windowSamples
    this.ringCount = Math.min(this.windowSamples, this.ringCount + samples.length)
  }

  private snapshotRing(): Float32Array {
    const out = new Float32Array(this.ringCount)
    if (this.ringCount < this.windowSamples) {
      out.set(this.ring.subarray(0, this.ringCount), 0)
      return out
    }
    const tailLen = this.windowSamples - this.ringWrite
    out.set(this.ring.subarray(this.ringWrite), 0)
    if (tailLen < this.windowSamples) {
      out.set(this.ring.subarray(0, this.ringWrite), tailLen)
    }
    return out
  }
}
