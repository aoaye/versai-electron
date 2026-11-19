/**
 * Post-service speaker diarization capability gate types (VRS-275).
 *
 * Mirrors the VRS-268 archive retrieval gate shape so the harness, tests, and
 * downstream integration all consume the same version + evidence-designation
 * discipline. Nothing in this file touches audio, embeddings, or the network.
 */

import type {
  DiarizationGateDecision,
  DiarizationProfileId
} from '../../../../src/shared/speakerDiarization/diarizationProfile'

export type { DiarizationGateDecision } from '../../../../src/shared/speakerDiarization/diarizationProfile'

export type DiarizationEvidenceDesignation = 'synthetic-regression-only'

/** Corpus condition dimensions the harness reports over. */
export type DiarizationRoomCondition = 'dry' | 'reverb'
export type DiarizationNoiseCondition = 'quiet' | 'noisy'
export type DiarizationMusicCondition = 'noMusic' | 'withMusic'
export type DiarizationLanguageCondition = 'english' | 'nonEnglish' | 'codeSwitch'
export type DiarizationChannelCondition = 'singleMic' | 'lavAndFloor'

export interface DiarizationBreakdownDimensions {
  readonly room: DiarizationRoomCondition
  readonly noise: DiarizationNoiseCondition
  readonly music: DiarizationMusicCondition
  readonly language: DiarizationLanguageCondition
  readonly channel: DiarizationChannelCondition
}

export interface DiarizationCapabilityPolicyEntry {
  readonly decision: DiarizationGateDecision
  readonly evidenceDesignation: DiarizationEvidenceDesignation
  readonly claimedShippable: boolean
  readonly requiredSyntheticRegression: boolean
  readonly safeDefault: 'manual' | 'disabled'
  readonly rationale: string
}

export interface DiarizationProceduralGateEntry {
  readonly decision: DiarizationGateDecision
  readonly rationale: string
}

export interface DiarizationCapabilityPolicy {
  readonly schemaVersion: number
  readonly policyVersion: string
  readonly sourceTicket: string
  readonly evidenceDesignation: DiarizationEvidenceDesignation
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
    readonly requiresRetainedRecordingOptIn: true
    readonly liveDiarizationAllowed: false
  }
  readonly allocation: {
    readonly forbidRendererOrLiveExecution: true
    readonly maxCorpusDurationSecs: number
    readonly maxSpeakersPerSession: number
  }
  readonly capabilities: Readonly<Record<DiarizationProfileId, DiarizationCapabilityPolicyEntry>>
  readonly proceduralGates: Readonly<Record<string, DiarizationProceduralGateEntry>>
  readonly selectedDefault: {
    readonly profile: DiarizationProfileId
    readonly manualAssignmentFallback: 'manual_baseline'
  }
}

export interface DiarizationProfileThresholds {
  /**
   * Diarization Error Rate ceiling (fraction 0..1). Lower is better.
   * Manual baseline is measured against speaker-perfect gold so DER is 0.
   */
  readonly maxDer: number
  /** Maximum confusion (fraction of correctly-detected speech attributed to the wrong speaker). */
  readonly maxConfusion: number
  /** Maximum overlap miss (fraction of overlap frames the profile fails to flag). */
  readonly maxOverlapMissRate: number
  /** Minimum abstention rate on non-speech / music segments. */
  readonly minAbstentionOnNonSpeech: number
  /** Maximum absolute alignment error (ms) between predicted turns and gold. */
  readonly maxAlignmentErrorMs: number
  /** Ceiling for p95 processing latency per second of audio (ms). */
  readonly maxProcessingLatencyMsPerAudioSecP95: number
  /** Ceiling for RSS bytes during a synthetic run. */
  readonly maxRssBytes: number
  /** Ceiling for on-disk footprint (bytes) of derived artifacts. */
  readonly maxDiskBytes: number
  /** Ceiling for the shipped package delta (bytes) attributable to this profile. */
  readonly maxPackageDeltaBytes: number
}

export interface DiarizationThresholds {
  readonly schemaVersion: number
  readonly thresholdsVersion: string
  readonly sourceTicket: string
  readonly evidenceDesignation: DiarizationEvidenceDesignation
  readonly updatedAt: string
  readonly notes: string
  readonly fixture: string
  readonly profiles: {
    readonly manual_baseline: DiarizationProfileThresholds
  }
  readonly stubs: {
    readonly energy_vad_heuristic: { readonly expectStatus: 'DEFER' | 'BLOCKED' | 'UNAVAILABLE' }
    readonly agglomerative_local_stub: {
      readonly expectStatus: 'DEFER' | 'BLOCKED' | 'UNAVAILABLE'
    }
    readonly real_model_shipped: {
      readonly expectStatus: 'UNAVAILABLE' | 'BLOCKED'
    }
  }
  readonly allocation: {
    readonly requireForbidRendererOrLiveExecution: true
    readonly maxSpeakersPerSession: number
  }
}

export interface DiarizationBreakdownRow {
  readonly dimensions: DiarizationBreakdownDimensions
  readonly der: number | null
  readonly confusion: number | null
  readonly overlapMissRate: number | null
  readonly abstentionOnNonSpeech: number | null
  readonly alignmentErrorMs: number | null
  readonly sampleCount: number
}

export interface DiarizationAdapterReportRow {
  readonly profileId: DiarizationProfileId
  readonly status: DiarizationGateDecision | 'ok'
  readonly unavailableReason?: string
  readonly der: number | null
  readonly confusion: number | null
  readonly overlapMissRate: number | null
  readonly unknownRate: number | null
  readonly abstentionOnNonSpeech: number | null
  readonly alignmentErrorMs: number | null
  readonly processingLatencyMsPerAudioSecP95: number | null
  readonly rssBytes: number | null
  readonly diskBytes: number | null
  readonly packageDeltaBytes: number | null
  readonly sessionsScored: number
  readonly breakdowns: readonly DiarizationBreakdownRow[]
}

export interface DiarizationGateReportLike {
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
    readonly requiresRetainedRecordingOptIn: boolean
    readonly liveDiarizationAllowed: boolean
    readonly leakGuardTripped: boolean
  }
  readonly allocation: {
    readonly forbidRendererOrLiveExecution: boolean
    readonly maxSpeakersObserved: number
    readonly attemptedRendererOrLiveExecution: boolean
  }
  readonly rows: readonly DiarizationAdapterReportRow[]
}

export interface DiarizationCapabilityGateResult {
  readonly capability: DiarizationProfileId
  readonly decision: DiarizationGateDecision
  readonly policyDecision: DiarizationGateDecision
  readonly evidence: readonly string[]
}

export interface DiarizationProceduralGateResult {
  readonly id: string
  readonly decision: DiarizationGateDecision
  readonly evidence: readonly string[]
}

export interface DiarizationGateEvaluationResult {
  readonly schemaVersion: 1
  readonly policyVersion: string
  readonly thresholdsVersion: string
  readonly capabilities: readonly DiarizationCapabilityGateResult[]
  readonly proceduralGates: readonly DiarizationProceduralGateResult[]
  readonly privacyOk: boolean
  readonly allocationOk: boolean
  readonly exitNonZero: boolean
  readonly exitReasons: readonly string[]
  readonly selectedProfile: DiarizationProfileId
  readonly manualAssignmentFallback: 'manual_baseline'
}
