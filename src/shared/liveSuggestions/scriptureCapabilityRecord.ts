/**
 * Versioned VRS-216 scripture automation calibration record.
 * Higher automation is fail-closed until a later calibration records PASS
 * with consented field evidence (never from synthetic-regression alone).
 */

export type ScriptureAutomationCapability = 'suggestions_only' | 'auto_select' | 'auto_display'

export type ScriptureCalibrationStatus = 'pass' | 'available_unvalidated' | 'blocked'

export interface ScriptureCapabilityCalibration {
  status: ScriptureCalibrationStatus
  rationale: string
}

export const SCRIPTURE_AUTOMATION_POLICY_VERSION = 'v1' as const
export const SCRIPTURE_AUTOMATION_EVIDENCE_DESIGNATION = 'synthetic-regression-only' as const

export const SCRIPTURE_AUTOMATION_CALIBRATION = {
  version: 1 as const,
  policyVersion: SCRIPTURE_AUTOMATION_POLICY_VERSION,
  sourceTicket: 'VRS-216',
  evidenceDesignation: SCRIPTURE_AUTOMATION_EVIDENCE_DESIGNATION,
  consumes: {
    endToEndGates: 'end-to-end-gates.v1.json',
    promotionThresholds: 'promotion-thresholds.v1.json',
    traceSchema: 'live-scripture-e2e-trace.v1'
  },
  capabilities: {
    suggestions_only: {
      status: 'available_unvalidated',
      rationale:
        'Operator accept→Preview remains available; synthetic e2e exists but no consented field corpus.'
    },
    auto_select: {
      status: 'blocked',
      rationale:
        'No consented Preview-outcome calibration; VRS-317 held-out minCaseCount=0 (VRS-216).'
    },
    auto_display: {
      status: 'blocked',
      rationale: 'Live mutation requires field-proven gates; never synthetic PASS (VRS-216).'
    }
  } satisfies Record<ScriptureAutomationCapability, ScriptureCapabilityCalibration>
} as const

export type ScriptureAutomationCalibrationRecord = typeof SCRIPTURE_AUTOMATION_CALIBRATION

export function scriptureCapabilityCalibration(
  capability: ScriptureAutomationCapability
): ScriptureCapabilityCalibration {
  return SCRIPTURE_AUTOMATION_CALIBRATION.capabilities[capability]
}

export function isScriptureCapabilityCalibratedPass(
  capability: ScriptureAutomationCapability
): boolean {
  return scriptureCapabilityCalibration(capability).status === 'pass'
}

/**
 * VRS-217 may only enable capabilities present as `pass` in the approved policy.
 * Synthetic evidence designations can never approve automation passes.
 */
export function listApprovedScriptureAutomationCapabilities(): ScriptureAutomationCapability[] {
  if (SCRIPTURE_AUTOMATION_CALIBRATION.evidenceDesignation === 'synthetic-regression-only') {
    return []
  }
  return (
    Object.keys(SCRIPTURE_AUTOMATION_CALIBRATION.capabilities) as ScriptureAutomationCapability[]
  ).filter((capability) => isScriptureCapabilityCalibratedPass(capability))
}
