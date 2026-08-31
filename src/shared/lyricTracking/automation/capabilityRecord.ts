import { LYRIC_TRACKER_POLICY_VERSION } from '../tracker/types'

export type LyricAutomationCapability =
  | 'suggestions_only'
  | 'auto_select_slides'
  | 'auto_display_lyrics'

export type LyricCalibrationStatus = 'pass' | 'available_unvalidated' | 'blocked'

export interface LyricCapabilityCalibration {
  status: LyricCalibrationStatus
  rationale: string
}

/**
 * Versioned VRS-169 calibration record. Higher automation is fail-closed until a
 * later calibration records PASS for the same trackerId + policyVersion.
 */
export const LYRIC_AUTOMATION_CALIBRATION = {
  version: 1 as const,
  trackerId: 'adaptive-tracker-v1',
  policyVersion: LYRIC_TRACKER_POLICY_VERSION,
  sourceTicket: 'VRS-169',
  capabilities: {
    suggestions_only: {
      status: 'available_unvalidated',
      rationale:
        'Operator-gated Suggestions Only remains available; historical synthetic calibration is invalidated pending tracker-isolated replay.'
    },
    auto_select_slides: {
      status: 'blocked',
      rationale:
        'No consented field calibration; false matches and weak reacquisition remain (VRS-169).'
    },
    auto_display_lyrics: {
      status: 'blocked',
      rationale: 'Live mutation requires field-proven gates; blocked by VRS-169 calibration.'
    }
  } satisfies Record<LyricAutomationCapability, LyricCapabilityCalibration>
} as const

export type LyricAutomationCalibrationRecord = typeof LYRIC_AUTOMATION_CALIBRATION

export function lyricCapabilityCalibration(
  capability: LyricAutomationCapability
): LyricCapabilityCalibration {
  return LYRIC_AUTOMATION_CALIBRATION.capabilities[capability]
}

export function isLyricCapabilityCalibratedPass(capability: LyricAutomationCapability): boolean {
  return lyricCapabilityCalibration(capability).status === 'pass'
}
