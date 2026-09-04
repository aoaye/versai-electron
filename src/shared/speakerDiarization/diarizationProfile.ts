/**
 * Post-service speaker diarization profile selection (VRS-275).
 *
 * Consumed by VRS-276 (integration) and later Epic-45 tickets. Benchmark evidence
 * lives under `scripts/diarization-benchmark/`. This module intentionally freezes
 * `manual_baseline` as the safe default; live diarization stays disabled until
 * separately scoped and gated.
 *
 * Nothing in this module touches audio, embeddings, or the network. It ships only
 * types, constants, and pure guard helpers.
 */

export const DIARIZATION_PROFILE_VERSION = 'v1.0.0' as const

export const DIARIZATION_PROFILE_IDS = [
  'manual_baseline',
  'energy_vad_heuristic',
  'agglomerative_local_stub',
  'real_model_shipped'
] as const

export type DiarizationProfileId = (typeof DIARIZATION_PROFILE_IDS)[number]

export type DiarizationGateDecision = 'PASS' | 'BLOCKED' | 'DEFER' | 'UNAVAILABLE'

export type DiarizationSurface = 'post_service' | 'renderer' | 'live'

/**
 * Post-service diarization runs only on explicitly retained recordings +
 * transcript evidence; nothing leaves the device.
 */
export interface DiarizationPrivacyPolicy {
  /** Audio bytes are never transmitted off-device. */
  readonly forbidAudioOffDevice: true
  /** Voice embeddings / speaker vectors are never transmitted off-device. */
  readonly forbidEmbeddingOffDevice: true
  /** Diarization requires the ambient retained-recording opt-in (VRS-141). */
  readonly requiresRetainedRecordingOptIn: true
  /** Live diarization is not shipped in v1; must remain disabled. */
  readonly liveDiarization: {
    readonly allowed: false
    readonly rationale: string
  }
  /** Manual fallback is always available when a profile returns UNAVAILABLE/BLOCKED. */
  readonly manualAssignmentFallback: 'manual_baseline'
}

/**
 * Allocation contract: diarization runs only in the post-service analysis lane —
 * never as a live/renderer-blocking task.
 */
export interface DiarizationAllocationPolicy {
  /** Only the post-service analysis lane may run diarization work. */
  readonly allowedSurfaces: readonly ['post_service']
  /** Renderer + Live must never call a diarization adapter. */
  readonly forbidRendererOrLiveExecution: true
  /**
   * Cap the maximum synthetic corpus duration considered by the harness
   * (procedural-only; consented soak stays a local DEFER).
   */
  readonly maxCorpusDurationSecs: number
  /**
   * Cap the maximum number of speakers evaluated per synthetic session. Real
   * services with more participants must fall back to `manual_baseline`.
   */
  readonly maxSpeakersPerSession: number
}

export interface DiarizationProfileDecision {
  readonly profileId: DiarizationProfileId
  readonly decision: DiarizationGateDecision
  /** True only for profiles we ship enabled by default. */
  readonly claimedShippable: boolean
  readonly rationale: string
  readonly runtimePins: {
    readonly engine: string
    readonly licence: string
    readonly packagingRisk: 'none' | 'native_addon' | 'downloaded_model' | 'unknown'
  }
}

export interface DiarizationSelectedProfile {
  readonly version: typeof DIARIZATION_PROFILE_VERSION
  readonly sourceTicket: 'VRS-275'
  readonly evidenceDesignation: 'synthetic-regression-only'
  readonly updatedAt: string
  /** Frozen selection until a real-model lane clears independent packaging + accuracy soak. */
  readonly selectedProfile: DiarizationProfileId
  /** Always fall back to manual assignment when a profile is unavailable. */
  readonly manualAssignmentFallback: 'manual_baseline'
  readonly privacy: DiarizationPrivacyPolicy
  readonly allocation: DiarizationAllocationPolicy
  readonly profiles: readonly DiarizationProfileDecision[]
}

export const DIARIZATION_PRIVACY_POLICY: DiarizationPrivacyPolicy = {
  forbidAudioOffDevice: true,
  forbidEmbeddingOffDevice: true,
  requiresRetainedRecordingOptIn: true,
  liveDiarization: {
    allowed: false,
    rationale:
      'Live diarization is not shipped in v1. Real-time speaker attribution requires bounded latency + adaptation evidence that VRS-275 does not attempt.'
  },
  manualAssignmentFallback: 'manual_baseline'
}

export const DIARIZATION_ALLOCATION_POLICY: DiarizationAllocationPolicy = {
  allowedSurfaces: ['post_service'],
  forbidRendererOrLiveExecution: true,
  maxCorpusDurationSecs: 600,
  maxSpeakersPerSession: 8
}

/**
 * Selected profile freeze from the VRS-275 synthetic harness + packaging honesty.
 * No fabricated PASS: `real_model_shipped` remains UNAVAILABLE until an independent
 * ticket proves packaging + licence + accuracy.
 */
export const SELECTED_DIARIZATION_PROFILE: DiarizationSelectedProfile = {
  version: DIARIZATION_PROFILE_VERSION,
  sourceTicket: 'VRS-275',
  evidenceDesignation: 'synthetic-regression-only',
  updatedAt: '2026-09-04T00:00:00.000Z',
  selectedProfile: 'manual_baseline',
  manualAssignmentFallback: 'manual_baseline',
  privacy: DIARIZATION_PRIVACY_POLICY,
  allocation: DIARIZATION_ALLOCATION_POLICY,
  profiles: [
    {
      profileId: 'manual_baseline',
      decision: 'PASS',
      claimedShippable: true,
      rationale:
        'Manual assignment produces zero fabricated speaker attribution and is always available. Selected as the safe default until a local automatic profile clears synthetic floors + packaging soak.',
      runtimePins: {
        engine: 'manual review UI (VRS-278)',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'energy_vad_heuristic',
      decision: 'DEFER',
      claimedShippable: false,
      rationale:
        'Reuses `src/shared/energyVad` speech/silence hangover to segment turns without speaker identity. Provides useful segmentation only; cannot cluster speakers and mislabels overlap. Held DEFER until integrated with VRS-276.',
      runtimePins: {
        engine: 'EnergyVad (VRS-136)',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'agglomerative_local_stub',
      decision: 'DEFER',
      claimedShippable: false,
      rationale:
        'Local deterministic hash-embedding + agglomerative clustering stub. Demonstrates the adapter shape but does not learn speaker identity — cannot be shipped as an automatic profile.',
      runtimePins: {
        engine: 'HashEmbeddingEngine + agglomerative clustering (in-tree)',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'real_model_shipped',
      decision: 'UNAVAILABLE',
      claimedShippable: false,
      rationale:
        'No real diarization model is present in the app today. Adding an ONNX/pyannote-style embedding + clustering stack would poison packaging and requires an independent licence + soak ticket. Harness reports UNAVAILABLE.',
      runtimePins: {
        engine: 'no model shipped',
        licence: 'n/a',
        packagingRisk: 'downloaded_model'
      }
    }
  ]
}

export function diarizationProfileDecision(
  profileId: DiarizationProfileId
): DiarizationProfileDecision {
  const found = SELECTED_DIARIZATION_PROFILE.profiles.find((p) => p.profileId === profileId)
  if (!found) {
    throw new Error(`Unknown diarization profile: ${profileId}`)
  }
  return found
}

/**
 * Guard used by adapters + benchmark harness: diarization is post-service only.
 * Attempting to run it in the renderer or on the Live path is a programming
 * error that must throw before any audio is touched.
 */
export function assertPostServiceOnly(surface: DiarizationSurface): void {
  if (surface !== 'post_service') {
    throw new Error(
      `Diarization is post-service only (VRS-275 allocation policy); surface "${surface}" is forbidden`
    )
  }
}

/**
 * When a profile is not usable (UNAVAILABLE / BLOCKED / DEFER), callers must
 * fall back to manual assignment rather than lowering thresholds. This helper
 * captures the frozen fallback so consumers cannot silently pick a different
 * default.
 */
export function diarizationManualFallback(): 'manual_baseline' {
  return SELECTED_DIARIZATION_PROFILE.manualAssignmentFallback
}

/**
 * Returns true only for profiles whose decision is PASS. Anything else must
 * route to manual assignment — the caller cannot promote by lowering thresholds.
 */
export function isDiarizationProfileShippable(profileId: DiarizationProfileId): boolean {
  const decision = diarizationProfileDecision(profileId)
  return decision.decision === 'PASS' && decision.claimedShippable
}
