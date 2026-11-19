export {
  EPIC44_ARCHIVE_CAPABILITIES,
  EPIC44_PACKAGED_OS_IDS,
  type Epic44CapabilityGateResult,
  type Epic44CapabilityId,
  type Epic44CapabilityPolicy,
  type Epic44CapabilityPolicyEntry,
  type Epic44E2ECollectionsSummary,
  type Epic44E2EIngestSummary,
  type Epic44E2ELiveConcurrencySummary,
  type Epic44E2EMaintenanceSummary,
  type Epic44E2EPrivacySummary,
  type Epic44E2ESearchSummary,
  type Epic44E2EWorkspaceSummary,
  type Epic44EvidenceDesignation,
  type Epic44FailClosedResult,
  type Epic44GateDecision,
  type Epic44GateEvaluationResult,
  type Epic44PackagedOsId,
  type Epic44PlatformRecord,
  type Epic44PlatformRecordShape,
  type Epic44ProceduralGateEntry,
  type Epic44ProceduralGateResult,
  type Epic44SafeDefault,
  type Epic44Thresholds,
  type Epic44VerificationReport
} from './types'
export {
  EPIC44_REVIEW_INDEPENDENT_CAPABILITIES,
  EPIC44_SEMANTIC_OR_RETRIEVAL_CAPABILITIES,
  evaluateEpic44FailClosed,
  isLexicalOrStructuredFallbackAvailable,
  isReviewUsable
} from './failClosed'
export {
  EPIC44_ARCHIVE_CAPABILITY_RECORD,
  EPIC44_ARCHIVE_GATES_EVIDENCE_DESIGNATION,
  EPIC44_ARCHIVE_GATES_PLATFORMS_DIR,
  EPIC44_ARCHIVE_GATES_POLICY_REF,
  EPIC44_ARCHIVE_GATES_POLICY_VERSION,
  EPIC44_ARCHIVE_GATES_THRESHOLDS_REF,
  epic44CapabilityDecision,
  epic44PackagedDecision,
  type Epic44ArchiveCapabilityRecord,
  type Epic44CapabilityRecordEntry,
  type Epic44ProceduralRecordEntry
} from './capabilityRecord'
export { evaluateArchiveEpic44Gates } from './evaluateGates'
