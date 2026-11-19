/**
 * VRS-274 — Epic 44 (Local Service Archive & Cross-Service Search)
 * capability gate types and policy shapes.
 *
 * Mirrors the shape of `src/shared/serviceUnderstanding/gates/types.ts`
 * (VRS-227) so hosts can consume archive capability decisions the same way
 * they consume Service Understanding decisions. Never fabricates packaged
 * OS or large-archive PASS: those remain procedural DEFER until an operator
 * records evidence.
 */

import type {
  ArchiveRetrievalGateReportLike,
  ArchiveRetrievalGateEvaluationResult
} from '../archiveRetrievalGates/types'

/** Epic 44 aggregate capabilities exposed to hosts. */
export const EPIC44_ARCHIVE_CAPABILITIES = [
  'ingest',
  'retrieval',
  'search',
  'workspace',
  'collections',
  'maintenance',
  'liveConcurrency',
  'review'
] as const
export type Epic44CapabilityId = (typeof EPIC44_ARCHIVE_CAPABILITIES)[number]

/** Packaged operating systems whose gates must never auto-PASS from CI. */
export const EPIC44_PACKAGED_OS_IDS = ['windows', 'macos', 'linux'] as const
export type Epic44PackagedOsId = (typeof EPIC44_PACKAGED_OS_IDS)[number]

export type Epic44GateDecision = 'PASS' | 'BLOCKED' | 'DEFER'

export type Epic44EvidenceDesignation =
  | 'synthetic-regression-only'
  | 'field-evaluation'
  | 'packaged-evaluation'

export type Epic44SafeDefault =
  | 'enabled'
  | 'lexical_fallback'
  | 'structured_fallback'
  | 'disabled'
  | 'reference_only'

export interface Epic44CapabilityPolicyEntry {
  decision: Epic44GateDecision
  evidenceDesignation: Epic44EvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  safeDefault: Epic44SafeDefault
  rationale: string
}

export interface Epic44ProceduralGateEntry {
  decision: Epic44GateDecision
  rationale: string
  /** True when the gate promotes to PASS if an operator records the evidence. */
  operatorRecordable?: boolean
}

export interface Epic44CapabilityPolicy {
  schemaVersion: number
  policyVersion: string
  sourceTicket: string
  evidenceDesignation: Epic44EvidenceDesignation
  updatedAt: string
  notes: string
  consumes: Record<string, string>
  pins: {
    retrievalPolicyRef: string
    retrievalThresholdsRef: string
    retrievalProfileRef: string
    retrievalReportVersion: number
    epic44ReportVersion: number
    thresholdsVersion: string
    policyVersion: string
    modelId: string
    chunkProfileVersion: string
    profileVersion: string
  }
  failClosed: {
    /** When retrieval/search is BLOCKED, review still uses lexical/structured fallback. */
    lexicalOrStructuredFallbackWhenSemanticBlocked: true
    /** Canonical Service Review path stays usable if archive capabilities are BLOCKED. */
    reviewGatedOffByCapabilityFailure: false
  }
  capabilities: Record<Epic44CapabilityId, Epic44CapabilityPolicyEntry>
  proceduralGates: Record<string, Epic44ProceduralGateEntry>
  vrs274: {
    requireExactPolicyVersion: true
    /** Packaged OS may only promote to PASS via an operator-recorded platform record. */
    requirePackagedRecordForPromotion: true
    /** VRS-227 honesty: never fabricate packaged PASS. */
    forbidFabricatedPackagedPass: true
  }
}

export interface Epic44Thresholds {
  schemaVersion: number
  thresholdsVersion: string
  sourceTicket: string
  evidenceDesignation: Epic44EvidenceDesignation
  updatedAt: string
  notes: string
  ingest: {
    minCorrectAfterActivate: number
    minIdempotentRatio: number
  }
  search: {
    minRecallAt1: number
    minFilterCorrectness: number
    minEvidenceResolvedRatio: number
  }
  workspace: {
    minRebuildAfterPurgeCleanRatio: number
  }
  collections: {
    /** Reference-only exports must never leak private text. */
    maxPrivateTextLeaks: 0
  }
  maintenance: {
    /** Model/profile upgrade must activate a new generation without losing prior source-of-truth. */
    minUpgradeAtomicRatio: number
    /** Low-disk rebuild must fail closed without swapping the active generation. */
    minLowDiskFailClosedRatio: number
    /** Backup guard refuses maintenance while DB is closed. */
    minBackupGuardRefuseRatio: number
  }
  liveConcurrency: {
    /** Live yield: ingest/maintenance pauses under asrBusy; search still completes. */
    maxSearchLatencyMsWhileAsrBusy: number
  }
}

export interface Epic44PlatformRecordShape {
  schemaVersion: 1
  os: Epic44PackagedOsId
  recordedAt: string
  operator: string
  buildVersion: string
  runtime: string
  /** Operator-visible checklist derived from EVALUATION.md. */
  checklist: {
    ftsSearchWorks: boolean
    exactMatrixWorksInWorkspace: boolean
    lexicalFallbackWhenSemanticUnavailable: boolean
    archiveWorkspaceOpens: boolean
    maintenanceActionsWork: boolean
  }
  notes: string
}

export interface Epic44VerificationReport {
  version: 1
  sourceTicket: 'VRS-274'
  evidenceDesignation: Epic44EvidenceDesignation
  generatedAt: string
  configuration: {
    platform: string
    fixturePath: string
    epicId: 'epic-44'
  }
  retrieval: ArchiveRetrievalGateReportLike | null
  retrievalEvaluation: ArchiveRetrievalGateEvaluationResult | null
  e2e: {
    ingest: Epic44E2EIngestSummary
    search: Epic44E2ESearchSummary
    workspace: Epic44E2EWorkspaceSummary
    collections: Epic44E2ECollectionsSummary
    maintenance: Epic44E2EMaintenanceSummary
    liveConcurrency: Epic44E2ELiveConcurrencySummary
    privacy: Epic44E2EPrivacySummary
  }
  packaged: Record<Epic44PackagedOsId, Epic44PlatformRecord | null>
}

export interface Epic44PlatformRecord {
  os: Epic44PackagedOsId
  recordedAt: string
  operator: string
  buildVersion: string
  runtime: string
  checklistPass: boolean
  notes: string
}

export interface Epic44E2EIngestSummary {
  ingestedRuns: number
  activatedGenerations: number
  correctAfterActivateRatio: number
  idempotentRatio: number
}

export interface Epic44E2ESearchSummary {
  queriesRun: number
  recallAt1: number
  filterCorrectness: number
  evidenceResolvedRatio: number
  lexicalFallbackAvailable: boolean
}

export interface Epic44E2EWorkspaceSummary {
  rebuildAfterPurgeReintroducesText: boolean
  rebuildAfterPurgeCleanRatio: number
}

export interface Epic44E2ECollectionsSummary {
  exportsChecked: number
  privateTextLeaks: number
  referenceOnlyExportsRedact: boolean
}

export interface Epic44E2EMaintenanceSummary {
  upgradeAtomicRatio: number
  lowDiskFailClosedRatio: number
  backupGuardRefuseRatio: number
  priorGenerationRemainedActiveOnFailure: boolean
}

export interface Epic44E2ELiveConcurrencySummary {
  searchLatencyMsWhileAsrBusy: number
  ingestPausedUnderAsrBusy: boolean
  searchCompletedWithinBudget: boolean
}

export interface Epic44E2EPrivacySummary {
  /** After cascade delete, no chunk / fts / vector / snippet / export / saved-query / collection references remain. */
  privateTextRemainsAfterCascade: boolean
  /** Graph inputs not owned here yet — VRS-283 owns graph privacy. */
  graphInputsPresent: boolean
  chunksRemainingForDeletedRun: number
  ftsRemainingForDeletedRun: number
  vectorRemainingForDeletedRun: number
  snippetsInReport: number
  collectionsReferencingDeletedRun: number
  savedQueriesReferencingDeletedRun: number
  exportsReferencingDeletedRun: number
}

export interface Epic44CapabilityGateResult {
  capability: Epic44CapabilityId
  decision: Epic44GateDecision
  policyDecision: Epic44GateDecision
  evidenceDesignation: Epic44EvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  safeDefault: Epic44SafeDefault
  evidence: string[]
  rationale: string
}

export interface Epic44ProceduralGateResult {
  id: string
  decision: Epic44GateDecision
  operatorRecordable: boolean
  rationale: string
  evidence: string[]
}

export interface Epic44FailClosedResult {
  reviewUsable: boolean
  lexicalOrStructuredFallbackAvailable: boolean
  semanticOrRetrievalBlocked: boolean
  evidence: string[]
}

export interface Epic44GateEvaluationResult {
  schemaVersion: 1
  policyVersion: string
  thresholdsVersion: string
  evidenceDesignation: Epic44EvidenceDesignation
  capabilities: Epic44CapabilityGateResult[]
  proceduralGates: Epic44ProceduralGateResult[]
  failClosed: Epic44FailClosedResult
  packaged: Record<Epic44PackagedOsId, Epic44PlatformRecord | null>
  exitNonZero: boolean
  exitReasons: string[]
}
