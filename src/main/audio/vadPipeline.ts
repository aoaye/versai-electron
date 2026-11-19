import { AUDIO_SAMPLE_RATE } from '../../shared/audioCapture'
import {
  VAD_EVENT_RING_CAPACITY,
  type VadConfig,
  type VadEvent,
  type VadSnapshot,
  defaultVadConfig
} from '../../shared/audioVad'
import { EnergyVad } from '../../shared/energyVad'

export type VadPcmListener = (pcm16: Int16Array) => void
export type VadEventListener = (event: VadEvent) => void

/**
 * Post-queue VAD stage. Consumes drained PCM16, emits timing edges, and fans
 * PCM out to future transcription subscribers (VRS-137).
 */
export class VadPipeline {
  private readonly detector = new EnergyVad()
  private config = defaultVadConfig()
  private audioTimeMs = 0
  private readonly recentEvents: VadEvent[] = []
  private readonly eventListeners = new Set<VadEventListener>()
  private readonly pcmListeners = new Set<VadPcmListener>()

  configure(config: Partial<VadConfig>): void {
    const next = defaultVadConfig({ ...this.config, ...config })
    if (this.config.enabled && !next.enabled) {
      this.endOpenSpeech('disabled')
      this.detector.reset()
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

  /** End any open speech, zero the audio clock, and clear hangover for a new capture session. */
  resetSession(): void {
    this.endOpenSpeech('reset')
    this.detector.reset()
    this.audioTimeMs = 0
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

  /** Gateway drain consumer entrypoint. */
  consumeFrame = (pcm16: Int16Array): void => {
    if (pcm16.length === 0) return

    const chunkStartMs = this.audioTimeMs
    if (this.config.enabled) {
      const events = this.detector.process(pcm16, chunkStartMs)
      for (const event of events) {
        this.emitEvent(event)
      }
    }

    this.audioTimeMs += (pcm16.length / AUDIO_SAMPLE_RATE) * 1000

    for (const listener of this.pcmListeners) {
      listener(pcm16)
    }
  }

  getSnapshot(): VadSnapshot {
    return {
      enabled: this.config.enabled,
      inSpeech: this.detector.getInSpeech(),
      backend: this.config.backend,
      audioTimeMs: this.audioTimeMs,
      recentEvents: this.recentEvents.slice()
    }
  }

  private endOpenSpeech(reason: 'disabled' | 'reset' = 'reset'): void {
    if (!this.detector.getInSpeech()) return
    this.emitEvent({
      type: 'speechEnd',
      audioTimeMs: this.audioTimeMs,
      wallTimeMs: Date.now(),
      backend: 'energy',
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
