/**
 * Post-service speaker recognition capability gate types (VRS-279).
 *
 * Mirrors the VRS-275 diarization gate shape so the harness, tests, and any
 * downstream ticket (VRS-280) consume the same version + evidence-designation
 * discipline. Nothing in this file touches audio, embeddings, templates, or
 * the network. Templates never appear on any interface exported from this
 * module: adapters keep them in harness-local memory and reports carry only
 * scalar metrics.
 */

import type {
  SpeakerRecognitionGateDecision,
  SpeakerRecognitionProfileId
} from '../../../../src/shared/speakerRecognition/recognitionProfile'

export type { SpeakerRecognitionGateDecision } from '../../../../src/shared/speakerRecognition/recognitionProfile'

export type SpeakerRecognitionEvidenceDesignation = 'synthetic-regression-only'

/** Corpus condition dimensions the harness reports over. */
export type SpeakerRecognitionMicCondition = 'lav' | 'floor' | 'phone' | 'lapel'
export type SpeakerRecognitionRoomCondition = 'dry' | 'reverb'
export type SpeakerRecognitionNoiseCondition = 'quiet' | 'noisy'
export type SpeakerRecognitionSessionAgeCondition = 'sameSession' | 'nextDay' | 'nextMonth'
export type SpeakerRecognitionLanguageCondition = 'english' | 'nonEnglish' | 'codeSwitch'

export interface SpeakerRecognitionBreakdownDimensions {
  readonly mic: SpeakerRecognitionMicCondition
  readonly room: SpeakerRecognitionRoomCondition
  readonly noise: SpeakerRecognitionNoiseCondition
  readonly sessionAge: SpeakerRecognitionSessionAgeCondition
  readonly language: SpeakerRecognitionLanguageCondition
}

export interface SpeakerRecognitionCapabilityPolicyEntry {
  readonly decision: SpeakerRecognitionGateDecision
  readonly evidenceDesignation: SpeakerRecognitionEvidenceDesignation
  readonly claimedShippable: boolean
  readonly requiredSyntheticRegression: boolean
  readonly safeDefault: 'manual' | 'disabled'
  readonly rationale: string
}

export interface SpeakerRecognitionProceduralGateEntry {
  readonly decision: SpeakerRecognitionGateDecision
  readonly rationale: string
}

export interface SpeakerRecognitionCapabilityPolicy {
  readonly schemaVersion: number
  readonly policyVersion: string
  readonly sourceTicket: string
  readonly evidenceDesignation: SpeakerRecognitionEvidenceDesignation
  readonly updatedAt: string
  readonly notes: string
  readonly consumes: Readonly<Record<string, string>>
  readonly pins: {
    readonly corpusPath: string
    readonly corpusVersion: number
    readonly profileVersion: string
    readonly runtime: string
    readonly reportVersion: number
    readonly thresholdsVersion: string
    readonly policyVersion: string
    readonly modelId: string
    readonly dimension: number
  }
  readonly privacy: {
    readonly forbidAudioOffDevice: true
    readonly forbidEmbeddingOffDevice: true
    readonly forbidTemplateOffDevice: true
    readonly forbidTemplateInTelemetryOrExport: true
    readonly requiresVoiceEnrollmentConsent: true
    readonly requiresRetainedRecordingOptIn: true
    readonly liveRecognitionAllowed: false
  }
  readonly allocation: {
    readonly forbidRendererOrLiveExecution: true
    readonly maxCorpusDurationSecs: number
    readonly maxEnrolledSpeakers: number
    readonly maxTrialsPerRun: number
  }
  readonly capabilities: Readonly<
    Record<SpeakerRecognitionProfileId, SpeakerRecognitionCapabilityPolicyEntry>
  >
  readonly proceduralGates: Readonly<Record<string, SpeakerRecognitionProceduralGateEntry>>
  readonly selectedDefault: {
    readonly profile: SpeakerRecognitionProfileId
    readonly recognitionCapability: 'BLOCKED' | 'SUGGESTION_ONLY'
    readonly manualAssignmentFallback: 'manual_baseline'
  }
}

export interface SpeakerRecognitionProfileThresholds {
  /** Ceiling for FAR (false accept rate) on impostor trials. */
  readonly maxFar: number
  /** Ceiling for FRR (false reject rate) on genuine trials. */
  readonly maxFrr: number
  /** Ceiling for equal error rate. Lower is better; manual is 0. */
  readonly maxEer: number
  /** Floor for top-1 identification accuracy on closed-set trials. */
  readonly minTop1: number
  /** Floor for top-5 identification accuracy. */
  readonly minTop5: number
  /** Floor for open-set unknown reject rate (unknown speakers rejected). */
  readonly minOpenSetUnknownReject: number
  /** Ceiling for open-set false accept on unknown speakers. */
  readonly maxOpenSetUnknownFalseAccept: number
  /** Ceiling for expected calibration error (0..1). */
  readonly maxCalibrationError: number
  /** Ceiling for cross-session drift (FAR delta between sameSession and nextMonth). */
  readonly maxSessionDrift: number
  /** Ceiling for p95 processing latency per second of audio (ms). */
  readonly maxProcessingLatencyMsPerAudioSecP95: number
  /** Ceiling for RSS bytes during a synthetic run. */
  readonly maxRssBytes: number
  /** Ceiling for on-disk footprint (bytes) of derived artefacts. */
  readonly maxDiskBytes: number
  /** Ceiling for shipped package delta (bytes) attributable to this profile. */
  readonly maxPackageDeltaBytes: number
}

export interface SpeakerRecognitionThresholds {
  readonly schemaVersion: number
  readonly thresholdsVersion: string
  readonly sourceTicket: string
  readonly evidenceDesignation: SpeakerRecognitionEvidenceDesignation
  readonly updatedAt: string
  readonly notes: string
  readonly fixture: string
  readonly profiles: {
    readonly manual_baseline: SpeakerRecognitionProfileThresholds
  }
  readonly stubs: {
    readonly hash_embedding_stub: {
      readonly expectStatus: 'DEFER' | 'BLOCKED' | 'UNAVAILABLE'
    }
    readonly enrollment_agg_stub: {
      readonly expectStatus: 'DEFER' | 'BLOCKED' | 'UNAVAILABLE'
    }
    readonly real_model_shipped: {
      readonly expectStatus: 'UNAVAILABLE' | 'BLOCKED'
    }
  }
  readonly allocation: {
    readonly requireForbidRendererOrLiveExecution: true
    readonly maxEnrolledSpeakers: number
    readonly maxTrialsPerRun: number
  }
}

export interface SpeakerRecognitionBreakdownRow {
  readonly dimensions: SpeakerRecognitionBreakdownDimensions
  readonly far: number | null
  readonly frr: number | null
  readonly eer: number | null
  readonly top1: number | null
  readonly top5: number | null
  readonly openSetUnknownReject: number | null
  readonly openSetUnknownFalseAccept: number | null
  readonly calibrationError: number | null
  readonly sampleCount: number
}

export interface SpeakerRecognitionAdapterReportRow {
  readonly profileId: SpeakerRecognitionProfileId
  readonly status: SpeakerRecognitionGateDecision | 'ok'
  readonly unavailableReason?: string
  readonly far: number | null
  readonly frr: number | null
  readonly eer: number | null
  readonly top1: number | null
  readonly top5: number | null
  readonly openSetUnknownReject: number | null
  readonly openSetUnknownFalseAccept: number | null
  readonly calibrationError: number | null
  readonly sessionDrift: number | null
  readonly processingLatencyMsPerAudioSecP95: number | null
  readonly rssBytes: number | null
  readonly diskBytes: number | null
  readonly packageDeltaBytes: number | null
  readonly enrolledSpeakers: number
  readonly trialsScored: number
  readonly templatesDeletedAfterRun: boolean
  readonly breakdowns: readonly SpeakerRecognitionBreakdownRow[]
}

export interface SpeakerRecognitionGateReportLike {
  readonly version: number
  readonly evidenceDesignation: string
  readonly configuration: {
    readonly fixturePath: string
    readonly platform: string
    readonly modelId: string
    readonly dimension: number
  }
  readonly privacy: {
    readonly forbidAudioOffDevice: boolean
    readonly forbidEmbeddingOffDevice: boolean
    readonly forbidTemplateOffDevice: boolean
    readonly forbidTemplateInTelemetryOrExport: boolean
    readonly requiresVoiceEnrollmentConsent: boolean
    readonly requiresRetainedRecordingOptIn: boolean
    readonly liveRecognitionAllowed: boolean
    readonly leakGuardTripped: boolean
    readonly templateVectorLeakedInReport: boolean
  }
  readonly allocation: {
    readonly forbidRendererOrLiveExecution: boolean
    readonly maxEnrolledSpeakersObserved: number
    readonly totalTrialsObserved: number
    readonly attemptedRendererOrLiveExecution: boolean
  }
  readonly rows: readonly SpeakerRecognitionAdapterReportRow[]
}

export interface SpeakerRecognitionCapabilityGateResult {
  readonly capability: SpeakerRecognitionProfileId
  readonly decision: SpeakerRecognitionGateDecision
  readonly policyDecision: SpeakerRecognitionGateDecision
  readonly evidence: readonly string[]
}

export interface SpeakerRecognitionProceduralGateResult {
  readonly id: string
  readonly decision: SpeakerRecognitionGateDecision
  readonly evidence: readonly string[]
}

export interface SpeakerRecognitionGateEvaluationResult {
  readonly schemaVersion: 1
  readonly policyVersion: string
  readonly thresholdsVersion: string
  readonly capabilities: readonly SpeakerRecognitionCapabilityGateResult[]
  readonly proceduralGates: readonly SpeakerRecognitionProceduralGateResult[]
  readonly privacyOk: boolean
  readonly allocationOk: boolean
  readonly exitNonZero: boolean
  readonly exitReasons: readonly string[]
  readonly selectedProfile: SpeakerRecognitionProfileId
  readonly recognitionCapability: 'BLOCKED' | 'SUGGESTION_ONLY'
  readonly manualAssignmentFallback: 'manual_baseline'
}
