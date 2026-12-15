import { ASR_PACKS, ASR_PACK_IDS, isAsrPackId } from './modelPacks'
import type { StabilizationPolicyId } from '../transcriptStabilization'
import { AUDIO_SAMPLE_RATE } from '../audioCapture'
import type {
  LiveTranscriptionBackendId,
  TranscriptionConfig,
  TranscriptionPolicy
} from '../transcription'

export type LiveAsrHypothesisContract =
  | 'streaming-incremental'
  | 'cumulative-utterance'
  | 'sliding-window-merged'
export type LiveAsrConsumerTier = 'unified' | 'display' | 'retrieval'

export const LIVE_TRANSCRIPTION_PROFILE_WINDOW_MS = 2000
export const LIVE_TRANSCRIPTION_PROFILE_HOP_MS = 1000

const ZIPFORMER_EN_MODEL_ID = 'sherpa-onnx-streaming-zipformer-en-2023-06-26'
const ZIPFORMER_EN_BACKEND_ID = 'zipformer-en-sherpa'
const MOONSHINE_BASE_MODEL_ID = 'onnx-community/moonshine-base-ONNX'
const MOONSHINE_BASE_BACKEND_ID = 'moonshine-base-transformers'
const MOONSHINE_TINY_MODEL_ID = 'onnx-community/moonshine-tiny-ONNX'
const MOONSHINE_TINY_BACKEND_ID = 'moonshine-tiny-transformers'
const WHISPER_TINY_EN_MODEL_ID = 'Xenova/whisper-tiny.en'
const WHISPER_TINY_EN_BACKEND_ID = 'whisper-tiny-en-transformers'

export interface LiveAsrProfile {
  id: string
  backendId: string
  modelId: string
  windowMs: number
  hopMs: number
  minWindowMs: number
  policy: TranscriptionPolicy
  hypothesisContract: LiveAsrHypothesisContract
  stabilizationPolicyId: StabilizationPolicyId
  consumerTier: LiveAsrConsumerTier
  /** When set, retrieval tier reads display committed text delayed by this many ms. */
  retrievalDelayMs: number
  /** Optional paired display profile for two-tier benchmarks. */
  displayProfileId?: string
  hardwareTier: 'low' | 'mid' | 'high' | 'unspecified'
  notes?: string
}

export const DEFAULT_LIVE_ASR_PROFILE_ID = 'zipformer-en-streaming-v1'

const PROFILES: LiveAsrProfile[] = [
  {
    id: DEFAULT_LIVE_ASR_PROFILE_ID,
    backendId: ZIPFORMER_EN_BACKEND_ID,
    modelId: ZIPFORMER_EN_MODEL_ID,
    windowMs: 250,
    hopMs: 160,
    minWindowMs: 160,
    policy: 'windowed',
    hypothesisContract: 'streaming-incremental',
    stabilizationPolicyId: 'streaming-direct',
    consumerTier: 'unified',
    retrievalDelayMs: 0,
    hardwareTier: 'unspecified',
    notes: 'Production default — sherpa-onnx streaming Zipformer EN int8 with Bible hotwords'
  },
  {
    id: 'moonshine-base-unified-2000-v1',
    backendId: MOONSHINE_BASE_BACKEND_ID,
    modelId: MOONSHINE_BASE_MODEL_ID,
    windowMs: LIVE_TRANSCRIPTION_PROFILE_WINDOW_MS,
    hopMs: LIVE_TRANSCRIPTION_PROFILE_HOP_MS,
    minWindowMs: 400,
    policy: 'windowed',
    hypothesisContract: 'sliding-window-merged',
    stabilizationPolicyId: 'local-agreement-2',
    consumerTier: 'unified',
    retrievalDelayMs: 0,
    hardwareTier: 'unspecified',
    notes: 'Production default — 2000 ms Moonshine Base, LA-2 with sliding-window merge'
  },
  {
    id: 'moonshine-tiny-unified-500-v1',
    backendId: MOONSHINE_TINY_BACKEND_ID,
    modelId: MOONSHINE_TINY_MODEL_ID,
    windowMs: 500,
    hopMs: 250,
    minWindowMs: 200,
    policy: 'windowed',
    hypothesisContract: 'sliding-window-merged',
    stabilizationPolicyId: 'local-agreement-2',
    consumerTier: 'unified',
    retrievalDelayMs: 0,
    hardwareTier: 'low',
    notes: 'Factorial benchmark arm — Tiny model, short window'
  },
  {
    id: 'moonshine-tiny-display-500-v1',
    backendId: MOONSHINE_TINY_BACKEND_ID,
    modelId: MOONSHINE_TINY_MODEL_ID,
    windowMs: 500,
    hopMs: 250,
    minWindowMs: 200,
    policy: 'windowed',
    hypothesisContract: 'sliding-window-merged',
    stabilizationPolicyId: 'local-agreement-2',
    consumerTier: 'display',
    retrievalDelayMs: 0,
    hardwareTier: 'low',
    notes: 'Two-tier display arm — responsive Tiny profile'
  },
  {
    id: 'moonshine-base-retrieval-2000-v1',
    backendId: MOONSHINE_BASE_BACKEND_ID,
    modelId: MOONSHINE_BASE_MODEL_ID,
    windowMs: LIVE_TRANSCRIPTION_PROFILE_WINDOW_MS,
    hopMs: LIVE_TRANSCRIPTION_PROFILE_HOP_MS,
    minWindowMs: 400,
    policy: 'windowed',
    hypothesisContract: 'sliding-window-merged',
    stabilizationPolicyId: 'local-agreement-2',
    consumerTier: 'retrieval',
    retrievalDelayMs: 0,
    displayProfileId: 'moonshine-tiny-display-500-v1',
    hardwareTier: 'mid',
    notes: 'Two-tier retrieval arm — longer Base context for search'
  },
  {
    id: 'whisper-tiny-en-unified-2000-v1',
    backendId: WHISPER_TINY_EN_BACKEND_ID,
    modelId: WHISPER_TINY_EN_MODEL_ID,
    windowMs: LIVE_TRANSCRIPTION_PROFILE_WINDOW_MS,
    hopMs: LIVE_TRANSCRIPTION_PROFILE_HOP_MS,
    minWindowMs: 400,
    policy: 'windowed',
    hypothesisContract: 'sliding-window-merged',
    stabilizationPolicyId: 'local-agreement-2',
    consumerTier: 'unified',
    retrievalDelayMs: 0,
    hardwareTier: 'unspecified',
    notes: 'Comparator backend for benchmark matrix'
  }
]

for (const id of ASR_PACK_IDS) {
  const isOffline = !ASR_PACKS[id].streaming
  PROFILES.push({
    ...PROFILES[0],
    id,
    backendId: id,
    modelId: ASR_PACKS[id].modelId,
    windowMs: id === 'parakeet-tdt-en' ? 12000 : 560,
    hopMs: 560,
    minWindowMs: 20,
    hypothesisContract: isOffline ? 'cumulative-utterance' : 'streaming-incremental',
    policy: isOffline ? 'vad-gated-decode-once' : 'windowed',
    notes:
      id === 'qwen-mixed'
        ? 'English–Mandarin utterance-end decoding'
        : id === 'parakeet-tdt-en'
          ? 'English high-accuracy offline transducer (clause/valley cadence <= 12 s)'
          : 'Streaming transducer with 560 ms chunks'
  })
}

const profileById = new Map(PROFILES.map((profile) => [profile.id, profile]))

export function listLiveAsrProfiles(): LiveAsrProfile[] {
  return [...PROFILES]
}

export function getLiveAsrProfile(profileId: string): LiveAsrProfile | undefined {
  return profileById.get(profileId)
}

export function resolveLiveAsrProfile(profileId?: string): LiveAsrProfile {
  if (profileId) {
    const found = getLiveAsrProfile(profileId)
    if (found) return found
  }
  return profileById.get(DEFAULT_LIVE_ASR_PROFILE_ID)!
}

export function liveAsrProfileForBackend(
  backend: LiveTranscriptionBackendId = 'zipformer-en'
): LiveAsrProfile {
  if (isAsrPackId(backend)) return resolveLiveAsrProfile(backend)
  if (backend === 'moonshine-base') {
    return resolveLiveAsrProfile('moonshine-base-unified-2000-v1')
  }
  return resolveLiveAsrProfile(DEFAULT_LIVE_ASR_PROFILE_ID)
}

export function transcriptionConfigFromProfile(
  profile: LiveAsrProfile,
  partial?: Partial<TranscriptionConfig>
): TranscriptionConfig {
  return {
    sampleRate: partial?.sampleRate ?? AUDIO_SAMPLE_RATE,
    windowMs: partial?.windowMs ?? profile.windowMs,
    hopMs: partial?.hopMs ?? profile.hopMs,
    minWindowMs: partial?.minWindowMs ?? profile.minWindowMs,
    policy: partial?.policy ?? profile.policy,
    modelId: partial?.modelId ?? profile.modelId,
    backendId: partial?.backendId ?? profile.backendId,
    profileId: profile.id,
    hypothesisContract: profile.hypothesisContract,
    stabilizationPolicyId: profile.stabilizationPolicyId,
    consumerTier: profile.consumerTier,
    retrievalDelayMs: profile.retrievalDelayMs
  }
}

export function isTwoTierProfile(profile: LiveAsrProfile): boolean {
  return profile.consumerTier !== 'unified' || profile.displayProfileId != null
}
