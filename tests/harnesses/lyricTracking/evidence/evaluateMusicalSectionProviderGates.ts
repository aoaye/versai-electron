import {
  MUSICAL_SECTION_STRATEGY,
  type MusicalSectionStrategyDecision
} from '../../../../src/shared/lyricTracking/evidence/musicalSectionEvidence'

export const MUSICAL_SECTION_GATES_REF = 'scripts/musical-section-benchmark/provider-gates.v1.json'
export const MUSICAL_SECTION_EVIDENCE_DESIGNATION = 'corpus-unavailable-reject' as const

export interface MusicalSectionProviderGateMetrics {
  developmentCaseCount: number
  heldOutCaseCount: number
  packagedProfileCount: number
  approvedProviderCount: number
  selectAllowedByGates: boolean
  corpusMinimumsMet: boolean
}

export interface MusicalSectionProviderGateEvaluation {
  evidenceDesignation: typeof MUSICAL_SECTION_EVIDENCE_DESIGNATION
  thresholdAuthority: 'vrs-319'
  gatesRef: typeof MUSICAL_SECTION_GATES_REF
  decision: MusicalSectionStrategyDecision
  retainedPath: 'vad_only'
  approvedProviders: string[]
  metrics: MusicalSectionProviderGateMetrics
  rationale: string
}

/**
 * Fail-closed SELECT evaluation for musical-section providers (VRS-319).
 * Empty held-out / packaged coverage can never SELECT a MIR provider.
 */
export function evaluateMusicalSectionProviderGates(input?: {
  developmentCaseCount?: number
  heldOutCaseCount?: number
  packagedProfileCount?: number
  approvedProviders?: readonly string[]
  selectAllowedByGates?: boolean
}): MusicalSectionProviderGateEvaluation {
  const developmentCaseCount = input?.developmentCaseCount ?? 0
  const heldOutCaseCount = input?.heldOutCaseCount ?? 0
  const packagedProfileCount = input?.packagedProfileCount ?? 0
  const approvedProviders = [...(input?.approvedProviders ?? [])]
  const selectAllowedByGates = input?.selectAllowedByGates === true

  const corpusMinimumsMet =
    developmentCaseCount > 0 && heldOutCaseCount > 0 && packagedProfileCount > 0

  const canSelect =
    selectAllowedByGates &&
    corpusMinimumsMet &&
    approvedProviders.length > 0 &&
    MUSICAL_SECTION_STRATEGY.decision === 'select'

  const decision: MusicalSectionStrategyDecision = canSelect ? 'select' : 'reject'

  return {
    evidenceDesignation: MUSICAL_SECTION_EVIDENCE_DESIGNATION,
    thresholdAuthority: 'vrs-319',
    gatesRef: MUSICAL_SECTION_GATES_REF,
    decision,
    retainedPath: 'vad_only',
    approvedProviders: canSelect ? approvedProviders : [],
    metrics: {
      developmentCaseCount,
      heldOutCaseCount,
      packagedProfileCount,
      approvedProviderCount: approvedProviders.length,
      selectAllowedByGates,
      corpusMinimumsMet
    },
    rationale: canSelect
      ? 'Held-out and packaged gates met; SELECT requires independent implementation review.'
      : MUSICAL_SECTION_STRATEGY.rationale
  }
}
