import { AUDIO_SAMPLE_RATE } from './audioCapture'
import type { TranscriptionContext } from './transcriptionContext'

/** Live transcription types (VRS-137). Timing evidence only — not verse search. */

export const MOONSHINE_TINY_MODEL_ID = 'onnx-community/moonshine-tiny-ONNX'
export const MOONSHINE_TINY_BACKEND_ID = 'moonshine-tiny-transformers'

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

export function defaultTranscriptionConfig(
  partial?: Partial<TranscriptionConfig>
): TranscriptionConfig {
  const windowMs = partial?.windowMs ?? 500
  return {
    sampleRate: partial?.sampleRate ?? AUDIO_SAMPLE_RATE,
    windowMs,
    hopMs: partial?.hopMs ?? windowMs,
    minWindowMs: partial?.minWindowMs ?? 200,
    policy: partial?.policy ?? 'windowed',
    modelId: partial?.modelId ?? MOONSHINE_TINY_MODEL_ID,
    backendId: partial?.backendId ?? MOONSHINE_TINY_BACKEND_ID
  }
}
