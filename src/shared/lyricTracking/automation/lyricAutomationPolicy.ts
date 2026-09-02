import type { LyricTrackerMode } from '../tracker/types'
import {
  LYRIC_AUTOMATION_CALIBRATION,
  type LyricAutomationCapability,
  isLyricCapabilityCalibratedPass,
  listApprovedLyricAutomationCapabilities,
  lyricCapabilityCalibration
} from './capabilityRecord'

export type LyricAutomationAction = 'auto_select' | 'auto_display'

/** Minimum confidence to allow Preview/Live automation after a future calibration PASS. */
export const LYRIC_AUTOMATION_MIN_CONFIDENCE = 0.75

export interface LyricAutomationPolicyInput {
  action: LyricAutomationAction
  trackerId?: string | null
  policyVersion?: number | null
  health?: string | null
  mode?: LyricTrackerMode | null
  confidence?: number | null
  suggestedSlideId?: string | null
  mappedSlideId?: string | null
  songMatchesLive?: boolean
  suppressionActive?: boolean
  dwellSatisfied?: boolean
}

export interface LyricAutomationDecision {
  allow: boolean
  reason: string
  capability: LyricAutomationCapability
  calibrationVersion: typeof LYRIC_AUTOMATION_CALIBRATION.version
  policyVersion: number
}

function capabilityForAction(action: LyricAutomationAction): LyricAutomationCapability {
  return action === 'auto_select' ? 'auto_select_slides' : 'auto_display_lyrics'
}

/**
 * Pure fail-closed lyric automation policy (VRS-171).
 * Missing/ambiguous inputs deny. Calibration BLOCKED denies before any allow path.
 */
export function evaluateLyricAutomationDecision(
  input: LyricAutomationPolicyInput
): LyricAutomationDecision {
  const capability = capabilityForAction(input.action)
  const base = {
    capability,
    calibrationVersion: LYRIC_AUTOMATION_CALIBRATION.version,
    policyVersion: LYRIC_AUTOMATION_CALIBRATION.policyVersion
  }

  if (!listApprovedLyricAutomationCapabilities().includes(capability)) {
    return {
      ...base,
      allow: false,
      reason: 'calibration_not_approved'
    }
  }

  if (!isLyricCapabilityCalibratedPass(capability)) {
    return {
      ...base,
      allow: false,
      reason: `calibration_${lyricCapabilityCalibration(capability).status}`
    }
  }

  if (input.trackerId == null || input.trackerId === '') {
    return { ...base, allow: false, reason: 'tracker_id_missing' }
  }
  if (input.trackerId !== LYRIC_AUTOMATION_CALIBRATION.trackerId) {
    return { ...base, allow: false, reason: 'tracker_id_mismatch' }
  }

  if (input.policyVersion == null) {
    return { ...base, allow: false, reason: 'policy_version_missing' }
  }
  if (input.policyVersion !== LYRIC_AUTOMATION_CALIBRATION.policyVersion) {
    return { ...base, allow: false, reason: 'policy_version_mismatch' }
  }

  if (input.health !== 'ACTIVE') {
    return { ...base, allow: false, reason: `health_${input.health ?? 'null'}` }
  }

  if (input.mode !== 'TRACKING') {
    return { ...base, allow: false, reason: `mode_${input.mode ?? 'null'}` }
  }

  if (input.suppressionActive === true) {
    return { ...base, allow: false, reason: 'manual_suppression' }
  }

  if (input.dwellSatisfied !== true) {
    return { ...base, allow: false, reason: 'dwell_unsatisfied' }
  }

  if (input.songMatchesLive !== true) {
    return { ...base, allow: false, reason: 'song_mismatch' }
  }

  const target = input.mappedSlideId ?? input.suggestedSlideId
  if (!target) {
    return { ...base, allow: false, reason: 'unmapped_slide' }
  }

  if (typeof input.confidence !== 'number' || Number.isNaN(input.confidence)) {
    return { ...base, allow: false, reason: 'confidence_missing' }
  }
  if (input.confidence < LYRIC_AUTOMATION_MIN_CONFIDENCE) {
    return { ...base, allow: false, reason: 'confidence_low' }
  }

  // Reachable only after a future VRS-169 PASS for this capability with complete inputs.
  return { ...base, allow: true, reason: 'ok' }
}
