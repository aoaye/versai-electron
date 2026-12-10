import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import {
  VAD_DEFAULT_PREROLL_MS,
  VAD_EVENT_RING_CAPACITY,
  type VadConfig,
  type VadEvent,
  type VadSnapshot,
  type VoiceActivityDetector,
  defaultVadConfig
} from '../../shared/audioVad'
import type { TranscriptionAudioFrameTiming } from '../../shared/transcription'
import { EnergyVad } from '../../shared/energyVad'
import { SileroVad } from './sileroVad'

export type VadPcmListener = (pcm16: Int16Array, timing: TranscriptionAudioFrameTiming) => void
export type VadEventListener = (event: VadEvent) => void

export interface VadPipelineOptions {
  detector?: VoiceActivityDetector & { getInSpeech?(): boolean }
  preRollMs?: number
}

function createDefaultDetector(): VoiceActivityDetector & { getInSpeech?(): boolean } {
  try {
    return new SileroVad()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[vad] Falling back to EnergyVad (${message})`)
    return new EnergyVad()
  }
}

/**
 * Post-queue VAD stage. Runs Silero VAD (with EnergyVad fallback), maintains a
 * 300 ms pre-roll ring buffer, emits timing edges, and gates PCM forwarded to
 * transcription so silence/ambient noise never triggers ASR decodes.
 */
export class VadPipeline {
  private readonly detector: VoiceActivityDetector & { getInSpeech?(): boolean }
  private config: VadConfig
  private audioTimeMs = 0
  private lastCapturedEndMs: number | undefined
  private inSpeech = false
  private readonly preRollCapacitySamples: number
  private preRollBuffer: Int16Array
  private preRollLength = 0
  private preRollWriteIdx = 0
  private readonly recentEvents: VadEvent[] = []
  private readonly eventListeners = new Set<VadEventListener>()
  private readonly rawPcmListeners = new Set<VadPcmListener>()
  private readonly pcmListeners = new Set<VadPcmListener>()

  constructor(options: VadPipelineOptions = {}) {
    this.detector = options.detector ?? createDefaultDetector()
    this.config = defaultVadConfig({ backend: this.detector.id })
    this.detector.configure(this.config)
    const preRollMs = options.preRollMs ?? VAD_DEFAULT_PREROLL_MS
    this.preRollCapacitySamples = Math.max(0, Math.round((preRollMs / 1000) * AUDIO_SAMPLE_RATE))
    this.preRollBuffer = new Int16Array(this.preRollCapacitySamples)
  }

  configure(config: Partial<VadConfig>): void {
    const next = defaultVadConfig({
      ...this.config,
      ...config,
      backend: this.detector.id
    })
    if (this.config.enabled && !next.enabled) {
      this.endOpenSpeech('disabled')
      this.detector.reset()
      this.clearPreRoll()
    }
    this.config = next
    this.detector.configure(this.config)
  }

  getConfig(): VadConfig {
    return { ...this.config }
  }

  reset(): void {
    this.resetSession()
  }

  /** End any open speech, zero the audio clock, and clear hangover/pre-roll for a new session. */
  resetSession(): void {
    this.endOpenSpeech('reset')
    this.detector.reset()
    this.clearPreRoll()
    this.audioTimeMs = 0
    this.lastCapturedEndMs = undefined
    this.recentEvents.length = 0
  }

  subscribeEvents(listener: VadEventListener): () => void {
    this.eventListeners.add(listener)
    return () => {
      this.eventListeners.delete(listener)
    }
  }

  subscribePcm(listener: VadPcmListener): () => void {
    this.pcmListeners.add(listener)
    return () => {
      this.pcmListeners.delete(listener)
    }
  }

  subscribeRawPcm(listener: VadPcmListener): () => void {
    this.rawPcmListeners.add(listener)
    return () => this.rawPcmListeners.delete(listener)
  }

  /** Gateway drain consumer entrypoint. */
  consumeFrame = (pcm16: Int16Array, capturedEndMs?: number): void => {
    if (pcm16.length === 0) return

    const durationMs = (pcm16.length / AUDIO_SAMPLE_RATE) * 1000
    const capturedStartMs = capturedEndMs === undefined ? undefined : capturedEndMs - durationMs
    if (
      capturedStartMs !== undefined &&
      this.lastCapturedEndMs !== undefined &&
      capturedStartMs - this.lastCapturedEndMs > 80
    ) {
      this.endOpenSpeech('reset')
      this.detector.reset()
      this.clearPreRoll()
      this.audioTimeMs += capturedStartMs - this.lastCapturedEndMs
    }
    this.lastCapturedEndMs = capturedEndMs
    const chunkStartMs = this.audioTimeMs
    const timing = { audioStartMs: chunkStartMs, capturedStartMs }
    for (const listener of this.rawPcmListeners) listener(pcm16, timing)
    if (!this.config.enabled) {
      this.audioTimeMs += durationMs
      this.forwardPcm(pcm16, timing)
      return
    }

    const wasInSpeech = this.inSpeech
    const events = this.detector.process(pcm16, chunkStartMs)

    let sawSpeechStart = false
    let sawSpeechEnd = false
    for (const event of events) {
      if (event.type === 'speechStart') {
        this.inSpeech = true
        sawSpeechStart = true
      } else if (event.type === 'speechEnd') {
        this.inSpeech = false
        sawSpeechEnd = true
      }
      if (event.type !== 'speechEnd') this.emitEvent(event)
    }

    this.audioTimeMs += durationMs

    if (sawSpeechStart && !wasInSpeech) {
      const preRoll = this.drainPreRoll()
      if (preRoll.length > 0) {
        const preRollMs = (preRoll.length / AUDIO_SAMPLE_RATE) * 1000
        this.forwardPcm(preRoll, {
          audioStartMs: chunkStartMs - preRollMs,
          capturedStartMs: capturedStartMs === undefined ? undefined : capturedStartMs - preRollMs
        })
      }
      this.forwardPcm(pcm16, timing)
    } else if (wasInSpeech || this.inSpeech || sawSpeechEnd) {
      this.forwardPcm(pcm16, timing)
    } else {
      this.pushPreRoll(pcm16)
    }
    for (const event of events) {
      if (event.type === 'speechEnd') this.emitEvent(event)
    }
  }

  getSnapshot(): VadSnapshot {
    return {
      enabled: this.config.enabled,
      inSpeech: this.inSpeech || (this.detector.getInSpeech?.() ?? false),
      backend: this.config.backend,
      audioTimeMs: this.audioTimeMs,
      recentEvents: this.recentEvents.slice()
    }
  }

  private forwardPcm(pcm16: Int16Array, timing: TranscriptionAudioFrameTiming): void {
    for (const listener of this.pcmListeners) {
      listener(pcm16, timing)
    }
  }

  private pushPreRoll(pcm16: Int16Array): void {
    if (this.preRollCapacitySamples === 0) return
    const cap = this.preRollCapacitySamples
    if (pcm16.length >= cap) {
      this.preRollBuffer.set(pcm16.subarray(pcm16.length - cap), 0)
      this.preRollWriteIdx = 0
      this.preRollLength = cap
      return
    }
    for (let i = 0; i < pcm16.length; i += 1) {
      this.preRollBuffer[this.preRollWriteIdx] = pcm16[i] ?? 0
      this.preRollWriteIdx = (this.preRollWriteIdx + 1) % cap
    }
    this.preRollLength = Math.min(cap, this.preRollLength + pcm16.length)
  }

  private drainPreRoll(): Int16Array {
    if (this.preRollLength === 0) return new Int16Array(0)
    const cap = this.preRollCapacitySamples
    const out = new Int16Array(this.preRollLength)
    const startIdx = (this.preRollWriteIdx - this.preRollLength + cap) % cap
    if (startIdx + this.preRollLength <= cap) {
      out.set(this.preRollBuffer.subarray(startIdx, startIdx + this.preRollLength), 0)
    } else {
      const firstPart = cap - startIdx
      out.set(this.preRollBuffer.subarray(startIdx, cap), 0)
      out.set(this.preRollBuffer.subarray(0, this.preRollLength - firstPart), firstPart)
    }
    this.clearPreRoll()
    return out
  }

  private clearPreRoll(): void {
    this.preRollLength = 0
    this.preRollWriteIdx = 0
  }

  private endOpenSpeech(reason: 'disabled' | 'reset' = 'reset'): void {
    if (!this.inSpeech && !this.detector.getInSpeech?.()) return
    this.inSpeech = false
    this.emitEvent({
      type: 'speechEnd',
      audioTimeMs: this.audioTimeMs,
      wallTimeMs: Date.now(),
      backend: this.config.backend,
      reason
    })
  }

  private emitEvent(event: VadEvent): void {
    this.recentEvents.push(event)
    while (this.recentEvents.length > VAD_EVENT_RING_CAPACITY) {
      this.recentEvents.shift()
    }
    for (const listener of this.eventListeners) {
      listener(event)
    }
  }
}

let pipeline: VadPipeline | null = null

export function getVadPipeline(): VadPipeline {
  if (!pipeline) {
    pipeline = new VadPipeline()
  }
  return pipeline
}

export function resetVadPipeline(): void {
  pipeline?.reset()
  pipeline = null
}

export function setVadPipelineForTests(instance: VadPipeline | null): void {
  pipeline = instance
}

export function applyVadSettings(settings: {
  audioVadEnabled?: boolean
  audioVadSensitivity?: number
}): void {
  const vad = getVadPipeline()
  vad.configure({
    enabled: settings.audioVadEnabled !== false,
    sensitivity: settings.audioVadSensitivity
  })
}
