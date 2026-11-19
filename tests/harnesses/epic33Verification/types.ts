/**
 * VRS-326 — Epic 33 (Professional Stage, Broadcast & Synchronized Media)
 * capability gate types and policy shapes.
 *
 * Mirrors `src/shared/serviceArchive/archiveEpic44Gates/types.ts` (VRS-274)
 * honesty: never fabricates packaged OS or sustained six-hour PASS. Those remain
 * procedural DEFER until an operator records checklist evidence.
 */

/** Epic 33 aggregate capabilities exposed to hosts / verification harness. */
export const EPIC33_CAPABILITIES = [
  'corePresentation',
  'stage',
  'ndi',
  'audio',
  'recording',
  'timecode',
  'concurrentSubsystems',
  'faultRecovery'
] as const
export type Epic33CapabilityId = (typeof EPIC33_CAPABILITIES)[number]

/** Packaged operating systems whose gates must never auto-PASS from CI. */
export const EPIC33_PACKAGED_OS_IDS = ['windows', 'macos', 'linux'] as const
export type Epic33PackagedOsId = (typeof EPIC33_PACKAGED_OS_IDS)[number]

export type Epic33GateDecision = 'PASS' | 'BLOCKED' | 'DEFER'

export type Epic33EvidenceDesignation =
  | 'synthetic-regression-only'
  | 'field-evaluation'
  | 'packaged-evaluation'

export type Epic33SafeDefault = 'enabled' | 'disabled' | 'optional' | 'core_only'

export interface Epic33CapabilityPolicyEntry {
  decision: Epic33GateDecision
  evidenceDesignation: Epic33EvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  safeDefault: Epic33SafeDefault
  rationale: string
}

export interface Epic33ProceduralGateEntry {
  decision: Epic33GateDecision
  rationale: string
  /** True when the gate promotes to PASS if an operator records the evidence. */
  operatorRecordable?: boolean
}

export interface Epic33CapabilityPolicy {
  schemaVersion: number
  policyVersion: string
  sourceTicket: string
  evidenceDesignation: Epic33EvidenceDesignation
  updatedAt: string
  notes: string
  consumes: Record<string, string>
  pins: {
    thresholdsVersion: string
    policyVersion: string
    epic33ReportVersion: number
    stageBuilderBudgetMs: number
    ndiIntervalMsP95Budget: number
  }
  failClosed: {
    /** Optional subsystem BLOCKED must never gate off core Audience presentation. */
    corePresentationGatedOffByOptionalFailure: false
    optionalSubsystems: ReadonlyArray<Epic33CapabilityId>
  }
  capabilities: Record<Epic33CapabilityId, Epic33CapabilityPolicyEntry>
  proceduralGates: Record<string, Epic33ProceduralGateEntry>
  vrs326: {
    requireExactPolicyVersion: true
    /** Packaged OS may only promote to PASS via an operator-recorded platform record. */
    requirePackagedRecordForPromotion: true
    /** Never fabricate packaged PASS from CI / synthetic alone. */
    forbidFabricatedPackagedPass: true
    /** Sustained six-hour wall soak is procedural DEFER until operator record. */
    requireSixHourRecordForPromotion: true
  }
}

export interface Epic33Thresholds {
  schemaVersion: number
  thresholdsVersion: string
  sourceTicket: string
  evidenceDesignation: Epic33EvidenceDesignation
  updatedAt: string
  notes: string
  stage: {
    /** VRS-177 synthetic builder budget for multi-route payload builds. */
    maxPayloadBuildMs: number
  }
  ndi: {
    /** Generous p95 frame-interval budget (ms) for synthetic concurrent soak. */
    maxIntervalMsP95: number
    maxDroppedFrameRatio: number
  }
  audio: {
    /** Device-loss must silence routed buses (ratio of fault trials). */
    minDeviceLossSilenceRatio: number
  }
  recording: {
    maxSecretsInReport: 0
  }
  concurrent: {
    minSubsystemsActive: number
    maxStagePayloadBuildMs: number
  }
  fault: {
    minRecoveredRatio: number
  }
  virtualClock: {
    /** Six hours in service µs — virtual advance floor. */
    minAdvancedUs: number
  }
}

export interface Epic33PlatformRecordShape {
  schemaVersion: 1
  os: Epic33PackagedOsId
  recordedAt: string
  operator: string
  buildVersion: string
  runtime: string
  /** Operator-visible checklist for packaged professional-outputs soak. */
  checklist: {
    audienceCoreUsable: boolean
    stageRoutesRecover: boolean
    ndiSendOrHonestUnavailable: boolean
    audioRoutingOrHonestUnavailable: boolean
    recordingPolicyHonored: boolean
    timecodeMappingConsistent: boolean
  }
  notes: string
}

export interface Epic33PlatformRecord {
  os: Epic33PackagedOsId
  recordedAt: string
  operator: string
  buildVersion: string
  runtime: string
  checklistPass: boolean
  notes: string
}

export interface Epic33SixHourRecordShape {
  schemaVersion: 1
  recordedAt: string
  operator: string
  buildVersion: string
  runtime: string
  platform: string
  checklist: {
    virtualOrWallSixHourCompleted: boolean
    coreRemainedUsable: boolean
    mappingConsistentAfterAdvance: boolean
    budgetsWithinThresholds: boolean
  }
  notes: string
}

export interface Epic33SixHourRecord {
  recordedAt: string
  operator: string
  buildVersion: string
  runtime: string
  platform: string
  checklistPass: boolean
  notes: string
}

export interface Epic33E2EStageSummary {
  routesSimulated: number
  maxPayloadBuildMs: number
  audienceIsolated: boolean
}

export interface Epic33E2ENdiSummary {
  framesAccepted: number
  framesDropped: number
  intervalMsP95: number
  reconnectOk: boolean
  /** Honest unavailable (no SDK) is not a fabricated PASS. */
  honestUnavailable: boolean
}

export interface Epic33E2EAudioSummary {
  routingActive: boolean
  deviceLossSilenceRatio: number
  clickIsolatedFromMain: boolean
}

export interface Epic33E2ERecordingSummary {
  storageWritable: boolean
  policyHonored: boolean
  secretsInReport: number
}

export interface Epic33E2ETimecodeSummary {
  locked: boolean
  mappingConsistentAfterAdvance: boolean
}

export interface Epic33E2EConcurrentSummary {
  subsystemsActive: number
  maxStagePayloadBuildMs: number
  audienceUnblocked: boolean
  withinBudgets: boolean
}

export interface Epic33E2EFaultSummary {
  faultsInjected: number
  recoveredRatio: number
  coreRemainedUsable: boolean
  optionalBlockedWithoutCoreBlock: boolean
}

export interface Epic33E2EVirtualClockSummary {
  advancedUs: number
  mappingConsistent: boolean
  discontinuityHandled: boolean
}

export interface Epic33E2EPrivacySummary {
  secretsInReport: number
  audioPayloadsInReport: number
  lyricsInReport: number
}

export interface Epic33E2ECoreSummary {
  audiencePayloadOk: boolean
  blockingCore: false
}

export interface Epic33VerificationReport {
  version: 1
  sourceTicket: 'VRS-326'
  evidenceDesignation: Epic33EvidenceDesignation
  generatedAt: string
  configuration: {
    platform: string
    fixturePath: string
    epicId: 'epic-33'
  }
  e2e: {
    core: Epic33E2ECoreSummary
    stage: Epic33E2EStageSummary
    ndi: Epic33E2ENdiSummary
    audio: Epic33E2EAudioSummary
    recording: Epic33E2ERecordingSummary
    timecode: Epic33E2ETimecodeSummary
    concurrent: Epic33E2EConcurrentSummary
    fault: Epic33E2EFaultSummary
    virtualClock: Epic33E2EVirtualClockSummary
    privacy: Epic33E2EPrivacySummary
  }
  packaged: Record<Epic33PackagedOsId, Epic33PlatformRecord | null>
  /** Sustained six-hour operator record; null → procedural DEFER. */
  sustainedSixHour: Epic33SixHourRecord | null
}

export interface Epic33CapabilityGateResult {
  capability: Epic33CapabilityId
  decision: Epic33GateDecision
  policyDecision: Epic33GateDecision
  evidenceDesignation: Epic33EvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  safeDefault: Epic33SafeDefault
  evidence: string[]
  rationale: string
}

export interface Epic33ProceduralGateResult {
  id: string
  decision: Epic33GateDecision
  operatorRecordable: boolean
  rationale: string
  evidence: string[]
}

export interface Epic33FailClosedResult {
  corePresentationUsable: boolean
  optionalSubsystemBlocked: boolean
  evidence: string[]
}

export interface Epic33GateEvaluationResult {
  schemaVersion: 1
  policyVersion: string
  thresholdsVersion: string
  evidenceDesignation: Epic33EvidenceDesignation
  capabilities: Epic33CapabilityGateResult[]
  proceduralGates: Epic33ProceduralGateResult[]
  failClosed: Epic33FailClosedResult
  packaged: Record<Epic33PackagedOsId, Epic33PlatformRecord | null>
  sustainedSixHour: Epic33SixHourRecord | null
  exitNonZero: boolean
  exitReasons: string[]
}
