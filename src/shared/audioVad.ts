import { AUDIO_SAMPLE_RATE } from './audioCapture'

/** Live VAD shared types and defaults (VRS-136). Timing evidence only — not decode policy. */

export type VadBackendId = 'silero' | 'energy'

export type VadEventType = 'speechStart' | 'speechEnd'

export interface VadEvent {
  type: VadEventType
  /** Audio clock ms since pipeline session start (primary for schedulers). */
  audioTimeMs: number
  /** Wall clock epoch ms — diagnostics only. */
  wallTimeMs: number
  backend: VadBackendId
  /** Optional origin tag; synthetic shutdown edges ('disabled' | 'reset') do not trigger musical silence transitions. */
  reason?: 'vad' | 'disabled' | 'reset'
}

export interface VadConfig {
  enabled: boolean
  backend: VadBackendId
  /** 0 = most conservative (fewer false starts), 1 = most sensitive. */
  sensitivity: number
  hopMs: number
  minSpeechMs: number
  minSilenceMs: number
}

export interface VadSnapshot {
  enabled: boolean
  inSpeech: boolean
  backend: VadBackendId
  audioTimeMs: number
  recentEvents: VadEvent[]
}

export interface VoiceActivityDetector {
  readonly id: VadBackendId
  reset(): void
  configure(config: VadConfig): void
  /**
   * Feed contiguous 16 kHz mono PCM16. Returns 0..n edge events for this chunk.
   * `audioTimeMsAtChunkStart` is the session audio clock at pcm[0].
   */
  process(pcm16: Int16Array, audioTimeMsAtChunkStart: number): VadEvent[]
}

export const VAD_DEFAULT_HOP_MS = 20
export const VAD_DEFAULT_MIN_SPEECH_MS = 120
export const VAD_DEFAULT_MIN_SILENCE_MS = 250
export const VAD_DEFAULT_PREROLL_MS = 300
/** Conservative sanctuary default — fewer false starts in ambient noise. */
export const VAD_DEFAULT_SENSITIVITY = 0.35
export const VAD_EVENT_RING_CAPACITY = 64

export function clampVadSensitivity(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return VAD_DEFAULT_SENSITIVITY
  return Math.max(0, Math.min(1, n))
}

/**
 * Map sensitivity to PCM16-normalized RMS threshold.
 * 0 → 0.08 (hard to trigger), 1 → 0.008 (easy).
 */
export function rmsThresholdFromSensitivity(sensitivity: number): number {
  const s = clampVadSensitivity(sensitivity)
  return 0.08 - s * 0.072
}

/**
 * Map sensitivity [0..1] to Silero VAD speech probability threshold.
 * 0 → 0.50 (strict), 0.35 (default) → 0.29 (preserves soft sentence starts), 1 → 0.15 (sensitive).
 */
export function sileroThresholdFromSensitivity(sensitivity: number): number {
  const s = clampVadSensitivity(sensitivity)
  return Number((0.5 - s * 0.35).toFixed(3))
}

export function hopSamples(hopMs: number = VAD_DEFAULT_HOP_MS): number {
  return Math.max(1, Math.round((hopMs / 1000) * AUDIO_SAMPLE_RATE))
}

export function defaultVadConfig(partial?: Partial<VadConfig>): VadConfig {
  return {
    enabled: partial?.enabled !== false,
    backend: partial?.backend ?? 'silero',
    sensitivity: clampVadSensitivity(partial?.sensitivity ?? VAD_DEFAULT_SENSITIVITY),
    hopMs: partial?.hopMs ?? VAD_DEFAULT_HOP_MS,
    minSpeechMs: partial?.minSpeechMs ?? VAD_DEFAULT_MIN_SPEECH_MS,
    minSilenceMs: partial?.minSilenceMs ?? VAD_DEFAULT_MIN_SILENCE_MS
  }
}
