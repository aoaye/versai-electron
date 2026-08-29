import { AUDIO_SAMPLE_RATE } from './audioCapture'
import type { TranscriptionContext } from './transcriptionContext'

/** Live transcription types (VRS-137). Timing evidence only — not verse search. */

/** @deprecated Prefer moonshine-base for live; kept for tests and migration. */
export const MOONSHINE_TINY_MODEL_ID = 'onnx-community/moonshine-tiny-ONNX'
/** @deprecated Prefer moonshine-base for live; kept for tests and migration. */
export const MOONSHINE_TINY_BACKEND_ID = 'moonshine-tiny-transformers'

export const MOONSHINE_BASE_MODEL_ID = 'onnx-community/moonshine-base-ONNX'
export const MOONSHINE_BASE_BACKEND_ID = 'moonshine-base-transformers'

export const WHISPER_TINY_EN_MODEL_ID = 'Xenova/whisper-tiny.en'
export const WHISPER_TINY_EN_BACKEND_ID = 'whisper-tiny-en-transformers'

/** Longer windows give the decoder more context than the original 500 ms live path. */
export const LIVE_TRANSCRIPTION_WINDOW_MS = 2000
export const LIVE_TRANSCRIPTION_HOP_MS = 1000

export const LIVE_TRANSCRIPTION_BACKENDS = ['moonshine-base', 'whisper-tiny-en'] as const
export type LiveTranscriptionBackendId = (typeof LIVE_TRANSCRIPTION_BACKENDS)[number]

export type TranscriptionPolicy = 'windowed' | 'vad-gated-decode-once'
export type HypothesisKind = 'partial' | 'final'
export type TranscriptionPhase = 'idle' | 'loading' | 'ready' | 'running' | 'error'

export interface TranscriptionConfig {
  sampleRate: number
  windowMs: number
  hopMs: number
  minWindowMs: number
  policy: TranscriptionPolicy
  modelId: string
  backendId: string
}

export interface TranscriptionHypothesis {
  text: string
  kind: HypothesisKind
  audioTimeMs: number
  wallTimeMs: number
  backendId: string
}

export interface TranscriptionCapabilities {
  languages: string[]
  contextPrompt: boolean
}

export interface TranscriptionStatus {
  phase: TranscriptionPhase
  backendId: string
  modelId: string
  policy: TranscriptionPolicy
  windowMs: number
  error: string | null
}

export interface TranscriptionEngine {
  readonly id: string
  readonly capabilities: TranscriptionCapabilities
  start(config: TranscriptionConfig): Promise<void>
  pushAudio(pcm: Float32Array): void
  /** Scheduler-only: VAD-gated policy. Windowed engines may no-op. */
  notifySpeechEnd?(): void
  /** Discard pending PCM (VAD session reset / capture pause). */
  resetBuffer?(): void
  /** Apply biasing context when `capabilities.contextPrompt` (or similar) is supported. */
  updateContext?(context: TranscriptionContext): Promise<void>
  onHypothesis(cb: (hypothesis: TranscriptionHypothesis) => void): () => void
  stop(): Promise<void>
}

export function isLiveTranscriptionBackendId(value: unknown): value is LiveTranscriptionBackendId {
  return (
    typeof value === 'string' && (LIVE_TRANSCRIPTION_BACKENDS as readonly string[]).includes(value)
  )
}

export function liveTranscriptionProfile(
  backend: LiveTranscriptionBackendId = 'moonshine-base'
): Pick<
  TranscriptionConfig,
  'modelId' | 'backendId' | 'windowMs' | 'hopMs' | 'minWindowMs' | 'policy'
> {
  if (backend === 'whisper-tiny-en') {
    return {
      policy: 'windowed',
      windowMs: LIVE_TRANSCRIPTION_WINDOW_MS,
      hopMs: LIVE_TRANSCRIPTION_HOP_MS,
      minWindowMs: 400,
      modelId: WHISPER_TINY_EN_MODEL_ID,
      backendId: WHISPER_TINY_EN_BACKEND_ID
    }
  }
  return {
    policy: 'windowed',
    windowMs: LIVE_TRANSCRIPTION_WINDOW_MS,
    hopMs: LIVE_TRANSCRIPTION_HOP_MS,
    minWindowMs: 400,
    modelId: MOONSHINE_BASE_MODEL_ID,
    backendId: MOONSHINE_BASE_BACKEND_ID
  }
}

export function defaultTranscriptionConfig(
  partial?: Partial<TranscriptionConfig>
): TranscriptionConfig {
  const defaults = liveTranscriptionProfile('moonshine-base')
  const windowMs = partial?.windowMs ?? defaults.windowMs
  return {
    sampleRate: partial?.sampleRate ?? AUDIO_SAMPLE_RATE,
    windowMs,
    hopMs: partial?.hopMs ?? defaults.hopMs,
    minWindowMs: partial?.minWindowMs ?? defaults.minWindowMs,
    policy: partial?.policy ?? defaults.policy,
    modelId: partial?.modelId ?? defaults.modelId,
    backendId: partial?.backendId ?? defaults.backendId
  }
}
