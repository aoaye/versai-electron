import { AUDIO_SAMPLE_RATE } from './audioCapture'
import {
  type VadConfig,
  type VadEvent,
  type VoiceActivityDetector,
  defaultVadConfig,
  hopSamples,
  rmsThresholdFromSensitivity
} from './audioVad'

function pcm16Rms(samples: Int16Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const f = (samples[i] ?? 0) / 32768
    sum += f * f
  }
  return Math.sqrt(sum / samples.length)
}

/**
 * Energy VAD over PCM16 hops with speech/silence hangover.
 * Reimplements the spike hop idea without importing scripts/transcribe-spike.
 */
export class EnergyVad implements VoiceActivityDetector {
  readonly id = 'energy' as const
  private config = defaultVadConfig()
  private inSpeech = false
  private speechRunMs = 0
  private silenceRunMs = 0
  private pendingStartMs: number | null = null

  reset(): void {
    this.inSpeech = false
    this.speechRunMs = 0
    this.silenceRunMs = 0
    this.pendingStartMs = null
  }

  configure(config: VadConfig): void {
    this.config = defaultVadConfig(config)
  }

  process(pcm16: Int16Array, audioTimeMsAtChunkStart: number): VadEvent[] {
    if (!this.config.enabled || pcm16.length === 0) return []

    const hop = hopSamples(this.config.hopMs)
    const threshold = rmsThresholdFromSensitivity(this.config.sensitivity)
    const events: VadEvent[] = []
    let offset = 0
    let timeMs = audioTimeMsAtChunkStart

    while (offset < pcm16.length) {
      const end = Math.min(pcm16.length, offset + hop)
      const slice = pcm16.subarray(offset, end)
      const sliceMs = (slice.length / AUDIO_SAMPLE_RATE) * 1000
      const speaking = pcm16Rms(slice) >= threshold

      if (speaking) {
        this.silenceRunMs = 0
        if (!this.inSpeech) {
          if (this.pendingStartMs === null) this.pendingStartMs = timeMs
          this.speechRunMs += sliceMs
          if (this.speechRunMs >= this.config.minSpeechMs) {
            this.inSpeech = true
            events.push({
              type: 'speechStart',
              audioTimeMs: this.pendingStartMs ?? timeMs,
              wallTimeMs: Date.now(),
              backend: this.id
            })
            this.pendingStartMs = null
            this.speechRunMs = 0
          }
        }
      } else {
        this.speechRunMs = 0
        this.pendingStartMs = null
        if (this.inSpeech) {
          this.silenceRunMs += sliceMs
          if (this.silenceRunMs >= this.config.minSilenceMs) {
            this.inSpeech = false
            this.silenceRunMs = 0
            events.push({
              type: 'speechEnd',
              audioTimeMs: timeMs + sliceMs,
              wallTimeMs: Date.now(),
              backend: this.id
            })
          }
        }
      }

      offset = end
      timeMs += sliceMs
    }

    return events
  }

  getInSpeech(): boolean {
    return this.inSpeech
  }
}
