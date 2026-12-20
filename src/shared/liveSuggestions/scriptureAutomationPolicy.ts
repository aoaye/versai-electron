import type { SemanticOutcome } from '../retrieval/semanticReadiness'
import {
  SCRIPTURE_AUTOMATION_CALIBRATION,
  SCRIPTURE_AUTOMATION_POLICY_VERSION,
  isScriptureCapabilityCalibratedPass,
  listApprovedScriptureAutomationCapabilities,
  scriptureCapabilityCalibration,
  type ScriptureAutomationCapability
} from './scriptureCapabilityRecord'

export type ScriptureAutomationAction = 'auto_select' | 'auto_display'

/** Minimum promotion score for automation after a future calibration PASS. */
export const SCRIPTURE_AUTOMATION_MIN_SCORE = 0.55

export const SCRIPTURE_AUTOMATION_SUPPRESSION_MS = 5_000

export interface ScriptureAutomationPolicyInput {
  action: ScriptureAutomationAction
  policyVersion?: string | null
  automationLevel?: string | null
  serviceActive?: boolean
  origin?: import('./types').SuggestionCardModel['origin']
  candidateId?: string | null
  candidateVisible?: boolean
  candidateStale?: boolean
  dwellSatisfied?: boolean
  score?: number | null
  semanticOutcome?: SemanticOutcome | null
  retrievalPartialSemantic?: boolean
  outputMode?: string
  isFrozen?: boolean
  explicitCitation?: boolean
  suppressionActive?: boolean
  /** Auto-display: Preview already holds this suggestion. */
  previewMatchesCandidate?: boolean
}

export interface ScriptureAutomationDecision {
  allow: boolean
  reason: string
  capability: ScriptureAutomationCapability
  calibrationVersion: typeof SCRIPTURE_AUTOMATION_CALIBRATION.version
  policyVersion: typeof SCRIPTURE_AUTOMATION_POLICY_VERSION
  /** Interpreted automation decision — not a VRS-161 factual presentation event. */
  kind: 'interpreted_automation'
}

function capabilityForAction(action: ScriptureAutomationAction): ScriptureAutomationCapability {
  return action === 'auto_select' ? 'auto_select' : 'auto_display'
}

function isDegraded(input: ScriptureAutomationPolicyInput): string | null {
  if (input.retrievalPartialSemantic === true) return 'retrieval_partial_semantic'
  const outcome = input.semanticOutcome
  if (
    outcome === 'unavailable' ||
    outcome === 'building' ||
    outcome === 'timed_out' ||
    outcome === 'failed' ||
    outcome === 'incompatible' ||
    outcome === 'corrupt' ||
    outcome === 'stale'
  ) {
    return `semantic_${outcome}`
  }
  return null
}

function settingsAllowAction(
  action: ScriptureAutomationAction,
  level: string | null | undefined
): boolean {
  if (action === 'auto_select') return level === 'auto_select_scripture'
  return level === 'auto_display_scripture' || level === 'fully_automatic'
}

/**
 * Pure fail-closed scripture automation policy (VRS-217).
 * Missing/ambiguous inputs deny. VRS-216 BLOCKED / empty approved list denies first.
 */
export function evaluateScriptureAutomationDecision(
  input: ScriptureAutomationPolicyInput
): ScriptureAutomationDecision {
  const capability = capabilityForAction(input.action)
  const base = {
    capability,
    calibrationVersion: SCRIPTURE_AUTOMATION_CALIBRATION.version,
    policyVersion: SCRIPTURE_AUTOMATION_POLICY_VERSION,
    kind: 'interpreted_automation' as const
  }

  const approved = listApprovedScriptureAutomationCapabilities()
  if (!approved.includes(capability)) {
    return { ...base, allow: false, reason: 'calibration_not_approved' }
  }

  if (!isScriptureCapabilityCalibratedPass(capability)) {
    return {
      ...base,
      allow: false,
      reason: `calibration_${scriptureCapabilityCalibration(capability).status}`
    }
  }

  if (input.policyVersion == null || input.policyVersion === '') {
    return { ...base, allow: false, reason: 'policy_version_missing' }
  }
  if (input.policyVersion !== SCRIPTURE_AUTOMATION_POLICY_VERSION) {
    return { ...base, allow: false, reason: 'policy_version_mismatch' }
  }

  if (!settingsAllowAction(input.action, input.automationLevel)) {
    return { ...base, allow: false, reason: 'settings_level_mismatch' }
  }

  if (input.serviceActive !== true) {
    return { ...base, allow: false, reason: 'service_inactive' }
  }

  if (input.action === 'auto_display') {
    if (input.outputMode !== 'live' || input.isFrozen !== false)
      return { ...base, allow: false, reason: 'output_protected' }
    if (input.explicitCitation !== true)
      return { ...base, allow: false, reason: 'citation_required' }
  }
  if (input.suppressionActive === true) {
    return { ...base, allow: false, reason: 'manual_suppression' }
  }

  const degraded = isDegraded(input)
  if (degraded) {
    return { ...base, allow: false, reason: degraded }
  }

  if (input.origin !== 'live-detection')
    return { ...base, allow: false, reason: 'not_live_detection' }
  if (!input.candidateId) {
    return { ...base, allow: false, reason: 'candidate_missing' }
  }
  if (input.candidateVisible !== true) {
    return { ...base, allow: false, reason: 'candidate_not_visible' }
  }
  if (input.candidateStale === true) {
    return { ...base, allow: false, reason: 'candidate_stale' }
  }
  if (input.dwellSatisfied !== true) {
    return { ...base, allow: false, reason: 'dwell_unsatisfied' }
  }

  if (typeof input.score !== 'number' || Number.isNaN(input.score)) {
    return { ...base, allow: false, reason: 'score_missing' }
  }
  if (input.score < SCRIPTURE_AUTOMATION_MIN_SCORE) {
    return { ...base, allow: false, reason: 'score_low' }
  }

  if (input.action === 'auto_display' && input.previewMatchesCandidate !== true) {
    return { ...base, allow: false, reason: 'preview_mismatch' }
  }

  // Reachable only after a future VRS-216 PASS for this capability with complete inputs.
  return { ...base, allow: true, reason: 'ok' }
}
