/**
 * VRS-227 Service Understanding capability gate types and policy shapes.
 */

export const SERVICE_UNDERSTANDING_CAPABILITIES = [
  'phase',
  'timeline',
  'planAlignment',
  'topics',
  'facts',
  'notes',
  'liveProvisional',
  'review'
] as const

export type ServiceUnderstandingCapabilityId = (typeof SERVICE_UNDERSTANDING_CAPABILITIES)[number]

export type ServiceUnderstandingGateDecision = 'PASS' | 'BLOCKED' | 'DEFER'

export type ServiceUnderstandingEvidenceDesignation =
  | 'synthetic-regression-only'
  | 'field-evaluation'
  | 'packaged-evaluation'

export type ServiceUnderstandingSafeDefault =
  | 'advisory_enabled'
  | 'advisory_enabled_unvalidated'
  | 'enabled'
  | 'disabled'

export interface ServiceUnderstandingCapabilityPolicyEntry {
  decision: ServiceUnderstandingGateDecision
  evidenceDesignation: ServiceUnderstandingEvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  safeDefault: ServiceUnderstandingSafeDefault
  rationale: string
}

export interface ServiceUnderstandingProceduralGateEntry {
  decision: ServiceUnderstandingGateDecision
  rationale: string
}

export interface ServiceUnderstandingCapabilityPolicy {
  schemaVersion: number
  policyVersion: string
  sourceTicket: string
  evidenceDesignation: ServiceUnderstandingEvidenceDesignation
  updatedAt: string
  notes: string
  consumes: Record<string, string>
  pins: {
    corpusPath: string
    corpusVersion: number
    semanticsId: string
    defaultRecognizerId: string
    runtime: string
    reportVersion: number
    thresholdsVersion: string
    policyVersion: string
  }
  failClosed: {
    whenInterpretedOrSynthesizedBlocked: string
    factualReviewGatedOffByCapabilityFailure: boolean
  }
  capabilities: Record<ServiceUnderstandingCapabilityId, ServiceUnderstandingCapabilityPolicyEntry>
  proceduralGates: Record<string, ServiceUnderstandingProceduralGateEntry>
  vrs227: {
    approvedLiveProvisional: boolean
    requireExactPolicyVersion: true
    forceLiveProvisionalBlocked: boolean
  }
}

export interface ServiceUnderstandingThresholds {
  schemaVersion: number
  thresholdsVersion: string
  sourceTicket: string
  evidenceDesignation: ServiceUnderstandingEvidenceDesignation
  updatedAt: string
  notes: string
  recognizerId: string
  fixture: string
  capabilities: {
    phase: {
      minMicroF1: number
      minMacroF1: number
      minAbstentionRecall: number
      maxBoundaryErrorMeanUs: number
    }
    topics: {
      minBoundaryF1: number
      minLabelAccuracy: number
    }
    facts: {
      minPrecision: number
      minRecall: number
    }
    notes: {
      minCitationCoverage: number
      maxUnsupportedClaimRate: number
    }
  }
  liveProvisional: {
    allowPass: boolean
    requireIndependentLiveGate: boolean
  }
  review: {
    requireFactualReviewUsableWhenInterpretedBlocked: boolean
  }
}

/** Minimal harness report shape consumed by the gate evaluator. */
export interface ServiceUnderstandingGateReportLike {
  version: number
  semanticsId: string
  evidenceDesignation?: string
  configuration?: {
    recognizerId?: string
    fixturePath?: string
    platform?: string
  }
  aggregate: {
    microF1: number | null
    macroF1: number | null
    abstentionRecall: number | null
    boundaryErrorMeanUs: number | null
    topic: {
      boundaryF1: number | null
      labelAccuracy: number | null
    }
    extraction: {
      precision: number | null
      recall: number | null
    }
    noteEvidence: {
      citationCoverage: number | null
      unsupportedClaimRate: number | null
    }
  }
}

export interface ServiceUnderstandingCapabilityGateResult {
  capability: ServiceUnderstandingCapabilityId
  decision: ServiceUnderstandingGateDecision
  policyDecision: ServiceUnderstandingGateDecision
  evidenceDesignation: ServiceUnderstandingEvidenceDesignation
  claimedShippable: boolean
  requiredSyntheticRegression: boolean
  safeDefault: ServiceUnderstandingSafeDefault
  evidence: string[]
  rationale: string
}

export interface ServiceUnderstandingProceduralGateResult {
  id: string
  decision: ServiceUnderstandingGateDecision
  rationale: string
}

export interface ServiceUnderstandingFailClosedResult {
  factualReviewUsable: boolean
  interpretedOrSynthesizedBlocked: boolean
  evidence: string[]
}

export interface ServiceUnderstandingGateEvaluationResult {
  policyVersion: string
  thresholdsVersion: string
  evidenceDesignation: ServiceUnderstandingEvidenceDesignation
  pins: ServiceUnderstandingCapabilityPolicy['pins']
  capabilities: ServiceUnderstandingCapabilityGateResult[]
  proceduralGates: ServiceUnderstandingProceduralGateResult[]
  failClosed: ServiceUnderstandingFailClosedResult
  exitNonZero: boolean
  exitReasons: string[]
}
