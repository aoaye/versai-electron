import {
  LYRIC_AUTOMATION_CALIBRATION,
  LYRIC_AUTOMATION_EVIDENCE_DESIGNATION,
  type LyricAutomationCapability,
  type LyricCalibrationStatus
} from '../../../../src/shared/lyricTracking/automation/capabilityRecord'
import { LYRIC_WORSHIP_CONDITIONS, type LyricWorshipCondition } from '../replay/worshipConditions'

export interface LyricFieldCalibrationMetrics {
  syntheticCaseCount: number
  worshipConditionsCovered: LyricWorshipCondition[]
  fieldMinimumsMet: boolean
  heldOutCaseCount: number
}

export interface LyricFieldCapabilityDecision {
  capability: LyricAutomationCapability
  status: LyricCalibrationStatus
  rationale: string
}

export interface LyricFieldCalibrationEvaluation {
  evidenceDesignation: typeof LYRIC_AUTOMATION_EVIDENCE_DESIGNATION
  thresholdAuthority: 'vrs-318'
  metrics: LyricFieldCalibrationMetrics
  decisions: LyricFieldCapabilityDecision[]
}

/**
 * Map current evidence into VRS-318 capability decisions.
 * Synthetic / empty field coverage can never approve auto-select or auto-display PASS.
 */
export function evaluateLyricFieldCalibration(input?: {
  syntheticCaseCount?: number
  worshipConditionsCovered?: readonly LyricWorshipCondition[]
  heldOutCaseCount?: number
}): LyricFieldCalibrationEvaluation {
  const worshipConditionsCovered = [...(input?.worshipConditionsCovered ?? [])]
  const metrics: LyricFieldCalibrationMetrics = {
    syntheticCaseCount: input?.syntheticCaseCount ?? 0,
    worshipConditionsCovered,
    fieldMinimumsMet:
      worshipConditionsCovered.length >= LYRIC_WORSHIP_CONDITIONS.length &&
      (input?.heldOutCaseCount ?? 0) > 0,
    heldOutCaseCount: input?.heldOutCaseCount ?? 0
  }

  const decisions: LyricFieldCapabilityDecision[] = (
    Object.keys(LYRIC_AUTOMATION_CALIBRATION.capabilities) as LyricAutomationCapability[]
  ).map((capability) => {
    const recorded = LYRIC_AUTOMATION_CALIBRATION.capabilities[capability]
    if (
      LYRIC_AUTOMATION_CALIBRATION.evidenceDesignation === 'synthetic-regression-only' &&
      capability !== 'suggestions_only'
    ) {
      return {
        capability,
        status: 'blocked',
        rationale: recorded.rationale
      }
    }
    return {
      capability,
      status: recorded.status,
      rationale: recorded.rationale
    }
  })

  return {
    evidenceDesignation: LYRIC_AUTOMATION_EVIDENCE_DESIGNATION,
    thresholdAuthority: 'vrs-318',
    metrics,
    decisions
  }
}
