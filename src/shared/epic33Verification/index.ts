export {
  EPIC33_CAPABILITIES,
  EPIC33_PACKAGED_OS_IDS,
  type Epic33CapabilityGateResult,
  type Epic33CapabilityId,
  type Epic33CapabilityPolicy,
  type Epic33CapabilityPolicyEntry,
  type Epic33E2EAudioSummary,
  type Epic33E2EConcurrentSummary,
  type Epic33E2ECoreSummary,
  type Epic33E2EFaultSummary,
  type Epic33E2ENdiSummary,
  type Epic33E2EPrivacySummary,
  type Epic33E2ERecordingSummary,
  type Epic33E2EStageSummary,
  type Epic33E2ETimecodeSummary,
  type Epic33E2EVirtualClockSummary,
  type Epic33EvidenceDesignation,
  type Epic33FailClosedResult,
  type Epic33GateDecision,
  type Epic33GateEvaluationResult,
  type Epic33PackagedOsId,
  type Epic33PlatformRecord,
  type Epic33PlatformRecordShape,
  type Epic33ProceduralGateEntry,
  type Epic33ProceduralGateResult,
  type Epic33SafeDefault,
  type Epic33SixHourRecord,
  type Epic33SixHourRecordShape,
  type Epic33Thresholds,
  type Epic33VerificationReport
} from './types'
export {
  EPIC33_OPTIONAL_CAPABILITIES,
  evaluateEpic33FailClosed,
  isCorePresentationUsable
} from './failClosed'
export {
  EPIC33_CAPABILITY_RECORD,
  EPIC33_GATES_EVIDENCE_DESIGNATION,
  EPIC33_GATES_PLATFORMS_DIR,
  EPIC33_GATES_POLICY_REF,
  EPIC33_GATES_POLICY_VERSION,
  EPIC33_GATES_THRESHOLDS_REF,
  epic33CapabilityDecision,
  epic33PackagedDecision,
  type Epic33CapabilityRecord,
  type Epic33CapabilityRecordEntry,
  type Epic33ProceduralRecordEntry
} from './capabilityRecord'
export { evaluateEpic33Gates } from './evaluateGates'
export {
  emptyPlatformRecordShape,
  emptySixHourRecordShape,
  platformRecordFromShape,
  sixHourRecordFromShape
} from './platformRecord'
export {
  countAudioPayloadKeys,
  countLyricsKeys,
  countUnredactedSecrets,
  redactDiagnosticsPayload,
  redactSecrets,
  type DiagnosticsRedactionOptions,
  type RedactedObject,
  type RedactedValue
} from './diagnosticsRedaction'
export {
  EPIC33_SIX_HOURS_US,
  simulateConcurrentSubsystems,
  simulateFaultRecovery,
  simulateVirtualLongClock
} from './simulations'
