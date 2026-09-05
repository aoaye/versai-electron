/**
 * Post-service speaker recognition profile selection (VRS-279).
 *
 * Mirrors the VRS-275 diarization freeze shape but applies a strictly harder
 * honesty rule: voice recognition is biometric processing and false matches
 * are more harmful than an anonymous result. Until a licence-safe embedding
 * model clears FAR/FRR/unknown/privacy/drift gates in an independent ticket,
 * this module freezes `manual_baseline` (manual assignment; no biometric
 * recognition) with `recognitionCapability: 'BLOCKED'`.
 *
 * Nothing in this module touches audio, embeddings, templates, or the
 * network. It ships only types, constants, and pure guard helpers. Enrollment
 * templates never enter `src/shared/speakerIdentity/` or any production
 * repository — those tables are reserved for VRS-280 behind a consent gate.
 */

export const SPEAKER_RECOGNITION_PROFILE_VERSION = 'v1.0.0' as const

export const SPEAKER_RECOGNITION_PROFILE_IDS = [
  'manual_baseline',
  'hash_embedding_stub',
  'enrollment_agg_stub',
  'real_model_shipped'
] as const

export type SpeakerRecognitionProfileId = (typeof SPEAKER_RECOGNITION_PROFILE_IDS)[number]

export type SpeakerRecognitionGateDecision = 'PASS' | 'BLOCKED' | 'DEFER' | 'UNAVAILABLE'

export type SpeakerRecognitionSurface = 'post_service' | 'renderer' | 'live'

/**
 * Runtime capability of the recognition subsystem. BLOCKED means production
 * code must fall back to manual assignment and never surface an automatic
 * speaker match. There is no `ENABLED` variant in v1: enabling recognition
 * requires an independent ticket that ships a real model and passes gates.
 */
export type SpeakerRecognitionCapability = 'BLOCKED' | 'SUGGESTION_ONLY'

/**
 * Post-service recognition privacy contract. Templates, embeddings, and
 * audio never leave the device or enter telemetry/export. Live recognition
 * is blocked in v1 — bounded-latency adaptation evidence is a separate
 * ticket. Enrollment requires the reviewed voice enrollment consent from
 * VRS-277 *and* the ambient retained-recording opt-in from VRS-141.
 */
export interface SpeakerRecognitionPrivacyPolicy {
  /** Audio bytes are never transmitted off-device. */
  readonly forbidAudioOffDevice: true
  /** Voice embeddings / speaker vectors are never transmitted off-device. */
  readonly forbidEmbeddingOffDevice: true
  /** Enrollment templates (aggregated speaker representations) never leave the device. */
  readonly forbidTemplateOffDevice: true
  /** Templates are excluded from telemetry, crash reports, and exports by default. */
  readonly forbidTemplateInTelemetryOrExport: true
  /** Recognition requires the reviewed voice enrollment consent (VRS-277). */
  readonly requiresVoiceEnrollmentConsent: true
  /** Recognition also requires the ambient retained-recording opt-in (VRS-141). */
  readonly requiresRetainedRecordingOptIn: true
  /** Live recognition is not shipped in v1; must remain disabled. */
  readonly liveRecognition: {
    readonly allowed: false
    readonly rationale: string
  }
  /** Fallback for BLOCKED/UNAVAILABLE/DEFER outcomes is always manual assignment. */
  readonly manualAssignmentFallback: 'manual_baseline'
}

/**
 * Allocation contract: recognition benchmarking runs only in the post-service
 * analysis lane; the renderer and Live path must never enrol or score.
 */
export interface SpeakerRecognitionAllocationPolicy {
  readonly allowedSurfaces: readonly ['post_service']
  readonly forbidRendererOrLiveExecution: true
  /** Cap the max synthetic corpus duration considered by the harness. */
  readonly maxCorpusDurationSecs: number
  /** Cap the max number of enrolled speakers per synthetic run. */
  readonly maxEnrolledSpeakers: number
  /** Cap the max number of trials scored per synthetic run. */
  readonly maxTrialsPerRun: number
}

export interface SpeakerRecognitionProfileDecision {
  readonly profileId: SpeakerRecognitionProfileId
  readonly decision: SpeakerRecognitionGateDecision
  /** True only for profiles we ship enabled by default. */
  readonly claimedShippable: boolean
  readonly rationale: string
  readonly runtimePins: {
    readonly engine: string
    readonly licence: string
    readonly packagingRisk: 'none' | 'native_addon' | 'downloaded_model' | 'unknown'
  }
}

export interface SpeakerRecognitionSelectedProfile {
  readonly version: typeof SPEAKER_RECOGNITION_PROFILE_VERSION
  readonly sourceTicket: 'VRS-279'
  readonly evidenceDesignation: 'synthetic-regression-only'
  readonly updatedAt: string
  /** Frozen selection: manual assignment / no biometric recognition. */
  readonly selectedProfile: SpeakerRecognitionProfileId
  /** Runtime capability of speaker recognition: BLOCKED until a real profile PASSes. */
  readonly recognitionCapability: SpeakerRecognitionCapability
  /** Recognition is suggestion-only; a match never mutates identity without reviewer accept (VRS-280). */
  readonly suggestionOnly: true
  /** Fallback for any UNAVAILABLE/BLOCKED/DEFER outcome. */
  readonly manualAssignmentFallback: 'manual_baseline'
  readonly privacy: SpeakerRecognitionPrivacyPolicy
  readonly allocation: SpeakerRecognitionAllocationPolicy
  readonly profiles: readonly SpeakerRecognitionProfileDecision[]
}

export const SPEAKER_RECOGNITION_PRIVACY_POLICY: SpeakerRecognitionPrivacyPolicy = {
  forbidAudioOffDevice: true,
  forbidEmbeddingOffDevice: true,
  forbidTemplateOffDevice: true,
  forbidTemplateInTelemetryOrExport: true,
  requiresVoiceEnrollmentConsent: true,
  requiresRetainedRecordingOptIn: true,
  liveRecognition: {
    allowed: false,
    rationale:
      'Live speaker recognition is not shipped in v1. Bounded-latency adaptation, drift, and false-match evidence must be proven in an independent ticket before this is even scoped.'
  },
  manualAssignmentFallback: 'manual_baseline'
}

export const SPEAKER_RECOGNITION_ALLOCATION_POLICY: SpeakerRecognitionAllocationPolicy = {
  allowedSurfaces: ['post_service'],
  forbidRendererOrLiveExecution: true,
  maxCorpusDurationSecs: 600,
  maxEnrolledSpeakers: 12,
  maxTrialsPerRun: 4_000
}

/**
 * Selected profile freeze from the VRS-279 synthetic harness + packaging honesty.
 * No fabricated PASS: `real_model_shipped` remains UNAVAILABLE until an
 * independent ticket proves packaging + licence + accuracy + drift + open-set.
 * VRS-280 remains blocked while `recognitionCapability: 'BLOCKED'`.
 */
export const SELECTED_SPEAKER_RECOGNITION_PROFILE: SpeakerRecognitionSelectedProfile = {
  version: SPEAKER_RECOGNITION_PROFILE_VERSION,
  sourceTicket: 'VRS-279',
  evidenceDesignation: 'synthetic-regression-only',
  updatedAt: '2026-09-05T00:00:00.000Z',
  selectedProfile: 'manual_baseline',
  recognitionCapability: 'BLOCKED',
  suggestionOnly: true,
  manualAssignmentFallback: 'manual_baseline',
  privacy: SPEAKER_RECOGNITION_PRIVACY_POLICY,
  allocation: SPEAKER_RECOGNITION_ALLOCATION_POLICY,
  profiles: [
    {
      profileId: 'manual_baseline',
      decision: 'PASS',
      claimedShippable: true,
      rationale:
        'Manual assignment produces zero fabricated speaker recognition. The reviewer assigns each turn in Service Review (VRS-278); recognition capability remains BLOCKED until a real embedding profile clears independent gates. Selected as the safe default.',
      runtimePins: {
        engine: 'manual review UI (VRS-278)',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'hash_embedding_stub',
      decision: 'DEFER',
      claimedShippable: false,
      rationale:
        'Deterministic hash-embedding stub over synthetic speaker vectors. Demonstrates the enrol/score/deleteTemplate adapter shape without any real speaker representation; cannot be shipped as an automatic recognition profile.',
      runtimePins: {
        engine: 'HashEmbeddingStub (in-tree)',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'enrollment_agg_stub',
      decision: 'DEFER',
      claimedShippable: false,
      rationale:
        'Aggregated hash-embedding centroid stub. Same limitation as `hash_embedding_stub`: no real speaker embedding + no drift/open-set evidence. DEFER until a real model + soak ticket exists.',
      runtimePins: {
        engine: 'EnrollmentAggregationStub (in-tree)',
        licence: 'in-tree (VersAI)',
        packagingRisk: 'none'
      }
    },
    {
      profileId: 'real_model_shipped',
      decision: 'UNAVAILABLE',
      claimedShippable: false,
      rationale:
        'No real speaker recognition model is present in the app today. Adding an ECAPA/x-vector / ONNX stack would poison packaging and requires an independent licence + packaging + FAR/FRR/drift/open-set soak ticket. Harness reports UNAVAILABLE.',
      runtimePins: {
        engine: 'no model shipped',
        licence: 'n/a',
        packagingRisk: 'downloaded_model'
      }
    }
  ]
}

export function speakerRecognitionProfileDecision(
  profileId: SpeakerRecognitionProfileId
): SpeakerRecognitionProfileDecision {
  const found = SELECTED_SPEAKER_RECOGNITION_PROFILE.profiles.find((p) => p.profileId === profileId)
  if (!found) {
    throw new Error(`Unknown speaker recognition profile: ${profileId}`)
  }
  return found
}

/**
 * Guard used by adapters + benchmark harness: recognition is post-service only.
 * Attempting to run it in the renderer or on the Live path is a programming
 * error that must throw before any template is enrolled or scored.
 */
export function assertPostServiceOnly(surface: SpeakerRecognitionSurface): void {
  if (surface !== 'post_service') {
    throw new Error(
      `Speaker recognition is post-service only (VRS-279 allocation policy); surface "${surface}" is forbidden`
    )
  }
}

/**
 * When a profile is not usable (UNAVAILABLE / BLOCKED / DEFER), callers must
 * fall back to manual assignment rather than lowering thresholds. This helper
 * captures the frozen fallback so consumers cannot silently pick a different
 * default.
 */
export function recognitionManualFallback(): 'manual_baseline' {
  return SELECTED_SPEAKER_RECOGNITION_PROFILE.manualAssignmentFallback
}

/**
 * Returns true only for profiles whose decision is PASS. Any BLOCKED /
 * DEFER / UNAVAILABLE profile must route to manual assignment — the caller
 * cannot promote by lowering thresholds. Note that `manual_baseline` is
 * PASSing here because manual assignment (no biometric recognition) is the
 * shipped behaviour; a PASS here does *not* imply the recognition subsystem
 * is enabled — check `isRecognitionCapabilityBlocked()` for that.
 */
export function isRecognitionProfileShippable(profileId: SpeakerRecognitionProfileId): boolean {
  const decision = speakerRecognitionProfileDecision(profileId)
  return decision.decision === 'PASS' && decision.claimedShippable
}

/**
 * Convenience predicate — VRS-280 must guard every recognition entry point
 * with this before enrolling or scoring; when true, the code path is
 * disabled and manual assignment is the only surface exposed to reviewers.
 */
export function isRecognitionCapabilityBlocked(): boolean {
  return SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability === 'BLOCKED'
}
