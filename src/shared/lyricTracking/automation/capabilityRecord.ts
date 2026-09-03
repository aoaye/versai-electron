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

export const LYRIC_AUTOMATION_EVIDENCE_DESIGNATION = 'synthetic-regression-only' as const
export const LYRIC_FIELD_CALIBRATION_POLICY_VERSION = 'v1' as const

/**
 * Versioned lyric automation calibration (VRS-169 invalidated; VRS-318 field authority).
 * Higher automation is fail-closed until consented worship-audio calibration records PASS.
 * Synthetic / field-evaluation harness scores never approve auto-select or auto-display.
 */
export const LYRIC_AUTOMATION_CALIBRATION = {
  version: 1 as const,
  trackerId: 'adaptive-tracker-v1',
  policyVersion: LYRIC_TRACKER_POLICY_VERSION,
  fieldPolicyVersion: LYRIC_FIELD_CALIBRATION_POLICY_VERSION,
  sourceTicket: 'VRS-318',
  evidenceDesignation: LYRIC_AUTOMATION_EVIDENCE_DESIGNATION,
  consumes: {
    fieldGates: 'field-gates.v1.json',
    autoSelectGates: 'auto-select-gates.v1.json',
    autoDisplayGates: 'auto-display-gates.v1.json',
    replayThresholds: '../lyric-following-benchmark/thresholds.v2.json',
    semanticsId: 'lyric-following-duration-v2'
  },
  capabilities: {
    suggestions_only: {
      status: 'available_unvalidated',
      rationale:
        'Operator-gated Suggestions Only remains available; synthetic/field-evaluation replay is not release calibration (VRS-318).'
    },
    auto_select_slides: {
      status: 'blocked',
      rationale:
        'VRS-320 froze auto-select-gates.v1.json with empty shadow floors, canaryAllowed=false, and no packaged profiles; Auto-select stays BLOCKED until consented shadow evidence exists.'
    },
    auto_display_lyrics: {
      status: 'blocked',
      rationale:
        'VRS-321 froze auto-display-gates.v1.json with empty Live-shadow floors, canaryAllowed=false, and unmet Auto-select predecessor; Auto-display stays BLOCKED until audience-safe evidence exists.'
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

/**
 * VRS-320/321 may only enable capabilities present as `pass` and listed as approved.
 * Synthetic evidence designations can never approve automation passes.
 */
export function listApprovedLyricAutomationCapabilities(): LyricAutomationCapability[] {
  if (LYRIC_AUTOMATION_CALIBRATION.evidenceDesignation === 'synthetic-regression-only') {
    return []
  }
  return (
    Object.keys(LYRIC_AUTOMATION_CALIBRATION.capabilities) as LyricAutomationCapability[]
  ).filter((capability) => isLyricCapabilityCalibratedPass(capability))
}
