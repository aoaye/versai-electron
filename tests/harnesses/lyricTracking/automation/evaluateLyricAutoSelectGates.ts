import {
  LYRIC_AUTOMATION_CALIBRATION,
  listApprovedLyricAutomationCapabilities,
  type LyricAutomationCapability
} from '../../../../src/shared/lyricTracking/automation/capabilityRecord'

export const LYRIC_AUTO_SELECT_GATES_REF =
  'scripts/lyric-field-benchmark/auto-select-gates.v1.json' as const
export const LYRIC_AUTO_SELECT_EVIDENCE_DESIGNATION = 'shadow-corpus-unavailable' as const

export interface LyricAutoSelectGateMetrics {
  shadowServiceCount: number
  shadowTransitionCount: number
  heldOutServiceCount: number
  packagedProfileCount: number
  canaryAllowedByGates: boolean
  shadowMinimumsMet: boolean
}

export interface LyricAutoSelectGateEvaluation {
  evidenceDesignation: typeof LYRIC_AUTO_SELECT_EVIDENCE_DESIGNATION
  thresholdAuthority: 'vrs-320'
  gatesRef: typeof LYRIC_AUTO_SELECT_GATES_REF
  capability: 'auto_select_slides'
  status: 'blocked' | 'pass'
  canaryEnabled: boolean
  approvedCapabilities: LyricAutomationCapability[]
  metrics: LyricAutoSelectGateMetrics
  rationale: string
}

/**
 * Fail-closed Auto-select graduation evaluation (VRS-320).
 * Empty shadow / packaged coverage can never PASS or enable canary.
 */
export function evaluateLyricAutoSelectGates(input?: {
  shadowServiceCount?: number
  shadowTransitionCount?: number
  heldOutServiceCount?: number
  packagedProfileCount?: number
  canaryAllowedByGates?: boolean
}): LyricAutoSelectGateEvaluation {
  const shadowServiceCount = input?.shadowServiceCount ?? 0
  const shadowTransitionCount = input?.shadowTransitionCount ?? 0
  const heldOutServiceCount = input?.heldOutServiceCount ?? 0
  const packagedProfileCount = input?.packagedProfileCount ?? 0
  const canaryAllowedByGates = input?.canaryAllowedByGates === true

  const shadowMinimumsMet =
    shadowServiceCount > 0 &&
    shadowTransitionCount > 0 &&
    heldOutServiceCount > 0 &&
    packagedProfileCount > 0

  const approved = listApprovedLyricAutomationCapabilities()
  const autoSelectApproved = approved.includes('auto_select_slides')

  // Capability record remains `blocked` under synthetic/shadow-unavailable evidence;
  // SELECT/PASS requires both approved list membership and future record status flip.
  const canPass = canaryAllowedByGates && shadowMinimumsMet && autoSelectApproved

  return {
    evidenceDesignation: LYRIC_AUTO_SELECT_EVIDENCE_DESIGNATION,
    thresholdAuthority: 'vrs-320',
    gatesRef: LYRIC_AUTO_SELECT_GATES_REF,
    capability: 'auto_select_slides',
    status: canPass ? 'pass' : 'blocked',
    canaryEnabled: false,
    approvedCapabilities: canPass ? approved : [],
    metrics: {
      shadowServiceCount,
      shadowTransitionCount,
      heldOutServiceCount,
      packagedProfileCount,
      canaryAllowedByGates,
      shadowMinimumsMet
    },
    rationale: canPass
      ? 'Shadow and packaged gates met; canary requires independent implementation review.'
      : LYRIC_AUTOMATION_CALIBRATION.capabilities.auto_select_slides.rationale
  }
}
