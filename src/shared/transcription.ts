import { ASR_PACK_IDS, isAsrPackId } from './transcription/modelPacks'
import type { SpokenLanguage } from './transcription/languagePolicy'
import { AUDIO_SAMPLE_RATE } from './audioCapture'
import type { TranscriptionContext } from './transcriptionContext'
import type { StabilizationPolicyId } from './transcriptStabilization'
import {
  liveAsrProfileForBackend,
  transcriptionConfigFromProfile,
  type LiveAsrConsumerTier,
  type LiveAsrHypothesisContract
} from './transcription/liveAsrProfiles'

import {
  normalizePerformanceMode,
  type SystemPerformanceMode
} from './transcription/qualityRouting'

export {
  classifySpokenLanguage,
  DEFAULT_SPOKEN_LANGUAGE,
  isHighOrUltraPerformanceMode,
  migrateLegacyAsrSettings,
  normalizePerformanceMode,
  normalizeSpokenLanguage,
  resolveTranscriptionStart,
  resolveTranscriptionTierPlan,
  SYSTEM_PERFORMANCE_MODES,
  type LegacyPerformanceMode,
  type MigratedAsrSettings,
  type ResolvedTranscriptionStart,
  type SpokenLanguageCategory,
  type SystemPerformanceMode,
  type TranscriptionTierPlan
} from './transcription/qualityRouting'

export {
  DEFAULT_LIVE_ASR_PROFILE_ID,
  listLiveAsrProfiles,
  getLiveAsrProfile,
  resolveLiveAsrProfile,
  liveAsrProfileForBackend,
  transcriptionConfigFromProfile,
  isTwoTierProfile,
  type LiveAsrProfile,
  type LiveAsrHypothesisContract,
  type LiveAsrConsumerTier
} from './transcription/liveAsrProfiles'

/** Live transcription types (VRS-137). Timing evidence only — not verse search. */

/** @deprecated Prefer moonshine-base for live; kept for tests and migration. */
export const MOONSHINE_TINY_MODEL_ID = 'onnx-community/moonshine-tiny-ONNX'
/** @deprecated Prefer moonshine-base for live; kept for tests and migration. */
export const MOONSHINE_TINY_BACKEND_ID = 'moonshine-tiny-transformers'

export const ZIPFORMER_EN_MODEL_ID = 'sherpa-onnx-streaming-zipformer-en-2023-06-26'
export const ZIPFORMER_EN_BACKEND_ID = 'zipformer-en-sherpa'

export const MOONSHINE_BASE_MODEL_ID = 'onnx-community/moonshine-base-ONNX'
export const MOONSHINE_BASE_BACKEND_ID = 'moonshine-base-transformers'

/** @deprecated Kept for migration compatibility; removed from LIVE_TRANSCRIPTION_BACKENDS due to RTF >= 1. */
export const WHISPER_TINY_EN_MODEL_ID = 'Xenova/whisper-tiny.en'
/** @deprecated Kept for migration compatibility; removed from LIVE_TRANSCRIPTION_BACKENDS due to RTF >= 1. */
export const WHISPER_TINY_EN_BACKEND_ID = 'whisper-tiny-en-transformers'

/** Longer windows give the decoder more context than the original 500 ms live path. */
export const LIVE_TRANSCRIPTION_WINDOW_MS = 2000
export const LIVE_TRANSCRIPTION_HOP_MS = 1000

export const LIVE_TRANSCRIPTION_BACKENDS = [
  'zipformer-en',
  'moonshine-base',
  ...ASR_PACK_IDS
] as const
export type LiveTranscriptionBackendId = (typeof LIVE_TRANSCRIPTION_BACKENDS)[number]

export type TranscriptionPolicy = 'windowed' | 'vad-gated-decode-once'
export type HypothesisKind = 'partial' | 'final'
export type TranscriptionPhase = 'idle' | 'loading' | 'ready' | 'running' | 'error'

export interface TranscriptionConfig {
  /** Main-process-resolved verified model pack, never accepted from renderer IPC. */
  packDirectory?: string
  /** Main-process-resolved verified Pass-2 offline finalizer pack, never accepted from renderer IPC. */
  secondPassPackDirectory?: string
  /** Internal/benchmark-only flag to disable Whisper Pass 2 on Zipformer without affecting Basic tier. */
  disableSecondPass?: boolean
  sampleRate: number
  windowMs: number
  hopMs: number
  minWindowMs: number
  policy: TranscriptionPolicy
  modelId: string
  backendId: string
  profileId: string
  hypothesisContract: LiveAsrHypothesisContract
  stabilizationPolicyId: StabilizationPolicyId
  consumerTier: LiveAsrConsumerTier
  retrievalDelayMs: number
  performanceMode?: SystemPerformanceMode
  spokenLanguage?: SpokenLanguage
}

export interface TranscriptionAudioFrameTiming {
  audioStartMs: number
  capturedStartMs?: number
}

export interface TranscriptionHypothesis {
  utteranceId?: string
  revision?: number
  capturedStartMs?: number
  capturedEndMs?: number
  text: string
  kind: HypothesisKind
  audioTimeMs: number
  wallTimeMs: number
  backendId: string
  profileId: string
  hypothesisContract: LiveAsrHypothesisContract
  windowStartMs: number
  windowEndMs: number
  hopMs: number
  /** VRS-348: indicates whether hypothesis is Pass 1 (fast action) or Pass 2 (reconciled). */
  pass?: 'pass1' | 'pass2'
  /** VRS-348: true for the immediate Pass-1 endpoint emitted before async Pass-2 finalization. */
  isPass1Endpoint?: boolean
  /** VRS-348: measured VAD speech gap preceding this utterance (ms). */
  precedingSpeechGapMs?: number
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
  profileId: string
  hypothesisContract: LiveAsrHypothesisContract
  consumerTier: LiveAsrConsumerTier
  spokenLanguage?: SpokenLanguage
  error: string | null
}

export interface TranscriptionEngine {
  readonly id: string
  readonly capabilities: TranscriptionCapabilities
  /** Continuous providers own endpointing and receive audio before local gating. */
  readonly audioInput?: 'continuous' | 'speech-gated'
  start(config: TranscriptionConfig): Promise<void>
  pushAudio(pcm: Float32Array, timing?: TranscriptionAudioFrameTiming): void
  /** Scheduler-only: VAD-gated policy. Windowed engines may no-op. */
  notifySpeechEnd?(): void
  /** Discard pending PCM (VAD session reset / capture pause). */
  resetBuffer?(): void
  /** Apply biasing context when `capabilities.contextPrompt` (or similar) is supported. */
  updateContext?(context: TranscriptionContext): Promise<void>
  /** Update unified system performance mode dynamically (AI-14). */
  setPerformanceMode?(mode: SystemPerformanceMode): void
  /** Await any in-flight async finalization before reading final transcript state. */
  flushPending?(): Promise<void>
  onHypothesis(cb: (hypothesis: TranscriptionHypothesis) => void): () => void
  stop(): Promise<void>
}

export function isLiveTranscriptionBackendId(value: unknown): value is LiveTranscriptionBackendId {
  return (
    typeof value === 'string' && (LIVE_TRANSCRIPTION_BACKENDS as readonly string[]).includes(value)
  )
}

export function liveTranscriptionProfile(
  backend: LiveTranscriptionBackendId = 'zipformer-en'
): Pick<
  TranscriptionConfig,
  | 'modelId'
  | 'backendId'
  | 'windowMs'
  | 'hopMs'
  | 'minWindowMs'
  | 'policy'
  | 'profileId'
  | 'hypothesisContract'
  | 'stabilizationPolicyId'
  | 'consumerTier'
  | 'retrievalDelayMs'
> {
  const profile = liveAsrProfileForBackend(backend)
  const config = transcriptionConfigFromProfile(profile)
  return {
    modelId: config.modelId,
    backendId: config.backendId,
    windowMs: config.windowMs,
    hopMs: config.hopMs,
    minWindowMs: config.minWindowMs,
    policy: config.policy,
    profileId: config.profileId,
    hypothesisContract: config.hypothesisContract,
    stabilizationPolicyId: config.stabilizationPolicyId,
    consumerTier: config.consumerTier,
    retrievalDelayMs: config.retrievalDelayMs
  }
}

export function defaultTranscriptionConfig(
  partial?: Partial<TranscriptionConfig>
): TranscriptionConfig {
  const profile = liveAsrProfileForBackend(
    isAsrPackId(partial?.backendId)
      ? partial.backendId
      : partial?.backendId === MOONSHINE_BASE_BACKEND_ID
        ? 'moonshine-base'
        : 'zipformer-en'
  )
  const base = transcriptionConfigFromProfile(profile, partial)
  const windowMs = partial?.windowMs ?? base.windowMs
  return {
    ...base,
    ...partial,
    sampleRate: partial?.sampleRate ?? AUDIO_SAMPLE_RATE,
    windowMs,
    hopMs: partial?.hopMs ?? base.hopMs,
    minWindowMs: partial?.minWindowMs ?? base.minWindowMs,
    policy: partial?.policy ?? base.policy,
    modelId: partial?.modelId ?? base.modelId,
    backendId: partial?.backendId ?? base.backendId,
    profileId: partial?.profileId ?? base.profileId,
    hypothesisContract: partial?.hypothesisContract ?? base.hypothesisContract,
    stabilizationPolicyId: partial?.stabilizationPolicyId ?? base.stabilizationPolicyId,
    consumerTier: partial?.consumerTier ?? base.consumerTier,
    retrievalDelayMs: partial?.retrievalDelayMs ?? base.retrievalDelayMs,
    performanceMode: normalizePerformanceMode(partial?.performanceMode, 'basic')
  }
}
