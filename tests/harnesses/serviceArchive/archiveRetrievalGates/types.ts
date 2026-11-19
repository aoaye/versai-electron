/**
 * Archive retrieval capability gate types (VRS-268).
 */

import type {
  ArchiveCorpusSizeClass,
  ArchiveRetrievalGateDecision,
  ArchiveRetrievalProfileId
} from '../../../../src/shared/serviceArchive/archiveRetrievalProfile'

export type { ArchiveRetrievalGateDecision } from '../../../../src/shared/serviceArchive/archiveRetrievalProfile'

export type ArchiveRetrievalEvidenceDesignation = 'synthetic-regression-only'

export interface ArchiveRetrievalCapabilityPolicyEntry {
  decision: ArchiveRetrievalGateDecision
  evidenceDesignation: ArchiveRetrievalEvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  approvedCorpusSizes: ArchiveCorpusSizeClass[]
  safeDefault: 'enabled' | 'lexical_fallback' | 'disabled'
  rationale: string
}

export interface ArchiveRetrievalProceduralGateEntry {
  decision: ArchiveRetrievalGateDecision
  rationale: string
}

export interface ArchiveRetrievalCapabilityPolicy {
  schemaVersion: number
  policyVersion: string
  sourceTicket: string
  evidenceDesignation: ArchiveRetrievalEvidenceDesignation
  updatedAt: string
  notes: string
  consumes: Record<string, string>
  pins: {
    corpusPath: string
    corpusVersion: number
    profileVersion: string
    runtime: string
    reportVersion: number
    thresholdsVersion: string
    policyVersion: string
    modelId: string
    dimension: number
    quantization: string
  }
  persistence: {
    vectorsRebuildableFromTextAndModelHashes: true
    acceleratorDisposable: true
    acceleratorMetadataFields: string[]
    forbidOpaqueIdOnlyVectorStore: true
  }
  allocation: {
    forbidUnboundedWholeArchiveOnRendererOrLive: true
    exactMatrixMaxRows: number
    lexicalFallbackWhenSemanticUnavailable: true
  }
  capabilities: Record<ArchiveRetrievalProfileId, ArchiveRetrievalCapabilityPolicyEntry>
  proceduralGates: Record<string, ArchiveRetrievalProceduralGateEntry>
  selectedDefault: {
    smallMedium: ArchiveRetrievalProfileId[]
    semanticUnavailableFallback: ArchiveRetrievalProfileId
  }
}

export interface ArchiveRetrievalProfileThresholds {
  minRecallAt1: number
  minMrr: number
  maxQueryLatencyMsP95: number
  maxIndexBuildMs: number
  maxRssBytes: number
  maxDiskBytes: number
  maxUpdateMs: number
  maxDeleteMs: number
  maxRebuildMs: number
}

export interface ArchiveRetrievalThresholds {
  schemaVersion: number
  thresholdsVersion: string
  sourceTicket: string
  evidenceDesignation: ArchiveRetrievalEvidenceDesignation
  updatedAt: string
  notes: string
  fixture: string
  profiles: {
    fts_lexical: ArchiveRetrievalProfileThresholds
    exact_bounded_matrix: ArchiveRetrievalProfileThresholds
  }
  stubs: {
    sqlite_vector: { expectStatus: 'UNAVAILABLE' | 'BLOCKED' }
    sidecar_ann: { expectStatus: 'UNAVAILABLE' | 'BLOCKED' | 'DEFER' }
  }
  allocation: {
    requireForbidUnboundedWholeArchiveOnRendererOrLive: true
    maxExactMatrixRows: number
  }
}

export interface ArchiveRetrievalAdapterReportRow {
  profileId: ArchiveRetrievalProfileId
  status: ArchiveRetrievalGateDecision | 'ok'
  corpusSize: ArchiveCorpusSizeClass
  recallAt1: number | null
  mrr: number | null
  queryLatencyMsP95: number | null
  indexBuildMs: number | null
  rssBytes: number | null
  diskBytes: number | null
  updateMs: number | null
  deleteMs: number | null
  rebuildMs: number | null
  rowCount: number | null
  unavailableReason?: string
  acceleratorMetadata?: {
    generation: number
    checksum: string
    modelId: string
    dimension: number
    quantization: string
    builtAt: string
  }
}

export interface ArchiveRetrievalGateReportLike {
  version: number
  evidenceDesignation: string
  configuration: {
    fixturePath: string
    platform: string
    modelId: string
    dimension: number
    quantization: string
  }
  persistence: {
    vectorsRebuildableFromTextAndModelHashes: boolean
    acceleratorDisposable: boolean
    forbidOpaqueIdOnlyVectorStore: boolean
  }
  allocation: {
    forbidUnboundedWholeArchiveOnRendererOrLive: boolean
    exactMatrixMaxRowsObserved: number
    attemptedUnboundedRendererOrLiveLoad: boolean
  }
  rows: ArchiveRetrievalAdapterReportRow[]
}

export interface ArchiveRetrievalCapabilityGateResult {
  capability: ArchiveRetrievalProfileId
  decision: ArchiveRetrievalGateDecision
  policyDecision: ArchiveRetrievalGateDecision
  evidence: string[]
}

export interface ArchiveRetrievalProceduralGateResult {
  id: string
  decision: ArchiveRetrievalGateDecision
  evidence: string[]
}

export interface ArchiveRetrievalGateEvaluationResult {
  schemaVersion: 1
  policyVersion: string
  thresholdsVersion: string
  capabilities: ArchiveRetrievalCapabilityGateResult[]
  proceduralGates: ArchiveRetrievalProceduralGateResult[]
  persistenceOk: boolean
  allocationOk: boolean
  exitNonZero: boolean
  exitReasons: string[]
}
