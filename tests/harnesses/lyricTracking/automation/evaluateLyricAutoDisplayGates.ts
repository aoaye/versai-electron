import {
  LYRIC_AUTOMATION_CALIBRATION,
  listApprovedLyricAutomationCapabilities,
  type LyricAutomationCapability
} from '../../../../src/shared/lyricTracking/automation/capabilityRecord'

export const LYRIC_AUTO_DISPLAY_GATES_REF =
  'scripts/lyric-field-benchmark/auto-display-gates.v1.json' as const
export const LYRIC_AUTO_DISPLAY_EVIDENCE_DESIGNATION = 'live-shadow-corpus-unavailable' as const

export interface LyricAutoDisplayGateMetrics {
  liveShadowServiceCount: number
  eligibleActionOpportunityCount: number
  heldOutServiceCount: number
  packagedProfileCount: number
  canaryAllowedByGates: boolean
  autoSelectPassed: boolean
  liveShadowMinimumsMet: boolean
}

export interface LyricAutoDisplayGateEvaluation {
  evidenceDesignation: typeof LYRIC_AUTO_DISPLAY_EVIDENCE_DESIGNATION
  thresholdAuthority: 'vrs-321'
  gatesRef: typeof LYRIC_AUTO_DISPLAY_GATES_REF
  capability: 'auto_display_lyrics'
  status: 'blocked' | 'pass'
  canaryEnabled: boolean
  approvedCapabilities: LyricAutomationCapability[]
  metrics: LyricAutoDisplayGateMetrics
  rationale: string
}

/**
 * Fail-closed Auto-display graduation evaluation (VRS-321).
 * Empty Live-shadow / packaged coverage, or unmet Auto-select, can never PASS or enable canary.
 */
export function evaluateLyricAutoDisplayGates(input?: {
  liveShadowServiceCount?: number
  eligibleActionOpportunityCount?: number
  heldOutServiceCount?: number
  packagedProfileCount?: number
  canaryAllowedByGates?: boolean
  autoSelectPassed?: boolean
}): LyricAutoDisplayGateEvaluation {
  const liveShadowServiceCount = input?.liveShadowServiceCount ?? 0
  const eligibleActionOpportunityCount = input?.eligibleActionOpportunityCount ?? 0
  const heldOutServiceCount = input?.heldOutServiceCount ?? 0
  const packagedProfileCount = input?.packagedProfileCount ?? 0
  const canaryAllowedByGates = input?.canaryAllowedByGates === true
  const autoSelectPassed = input?.autoSelectPassed === true

  const liveShadowMinimumsMet =
    liveShadowServiceCount > 0 &&
    eligibleActionOpportunityCount >= 300 &&
    heldOutServiceCount > 0 &&
    packagedProfileCount > 0

  const approved = listApprovedLyricAutomationCapabilities()
  const autoDisplayApproved = approved.includes('auto_display_lyrics')

  const canPass =
    canaryAllowedByGates && autoSelectPassed && liveShadowMinimumsMet && autoDisplayApproved

  return {
    evidenceDesignation: LYRIC_AUTO_DISPLAY_EVIDENCE_DESIGNATION,
    thresholdAuthority: 'vrs-321',
    gatesRef: LYRIC_AUTO_DISPLAY_GATES_REF,
    capability: 'auto_display_lyrics',
    status: canPass ? 'pass' : 'blocked',
    canaryEnabled: false,
    approvedCapabilities: canPass ? approved : [],
    metrics: {
      liveShadowServiceCount,
      eligibleActionOpportunityCount,
      heldOutServiceCount,
      packagedProfileCount,
      canaryAllowedByGates,
      autoSelectPassed,
      liveShadowMinimumsMet
    },
    rationale: canPass
      ? 'Live-shadow and packaged gates met after Auto-select PASS; canary requires independent implementation review.'
      : LYRIC_AUTOMATION_CALIBRATION.capabilities.auto_display_lyrics.rationale
  }
}
