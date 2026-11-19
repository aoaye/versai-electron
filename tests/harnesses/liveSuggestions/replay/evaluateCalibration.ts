import type { LiveScriptureCaseReport, LiveScriptureHarnessReport } from './types'
import {
  SCRIPTURE_AUTOMATION_CALIBRATION,
  SCRIPTURE_AUTOMATION_EVIDENCE_DESIGNATION,
  SCRIPTURE_AUTOMATION_POLICY_VERSION,
  type ScriptureAutomationCapability,
  type ScriptureCalibrationStatus
} from '../../../../src/shared/liveSuggestions/scriptureCapabilityRecord'

export interface ScriptureCalibrationMetrics {
  caseCount: number
  usefulHitRate: number
  abstentionRate: number
  medianTimeToUsefulMs: number | null
  meanChurnEvents: number
  falsePromotionRate: number
  wrongLiveRate: number
  diagnosableFailureRate: number
}

export interface ScriptureCapabilityDecision {
  capability: ScriptureAutomationCapability
  status: ScriptureCalibrationStatus
  rationale: string
}

export interface ScriptureCausalTrace {
  caseId: string
  causalId: string
  triggerIds: string[]
  cardIds: string[]
  operatorTypes: string[]
  previewRefId: string | null
  liveRefId: null
  queryTextHash: string | null
  usefulHit: boolean
  abstained: boolean
  diagnosableFailure: string | null
}

export interface ScriptureCalibrationEvaluation {
  policyVersion: typeof SCRIPTURE_AUTOMATION_POLICY_VERSION
  evidenceDesignation: typeof SCRIPTURE_AUTOMATION_EVIDENCE_DESIGNATION
  thresholdAuthority: 'vrs-216'
  metrics: ScriptureCalibrationMetrics
  decisions: ScriptureCapabilityDecision[]
  /** Redacted causal traces — no raw transcript/audio by default. */
  causalTraces: ScriptureCausalTrace[]
}

function hashQuery(text: string): string {
  // Deterministic non-cryptographic fingerprint for redacted exports (no Node crypto).
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function buildCausalTrace(report: LiveScriptureCaseReport): ScriptureCausalTrace {
  const triggerIds = report.searches.map((search) => search.triggerId)
  const cardIds = [
    ...new Set(report.searches.flatMap((search) => search.cards.map((c) => c.canonicalVerseId)))
  ]
  const firstQuery = report.searches[0]?.queryText ?? null
  return {
    caseId: report.caseId,
    causalId: `causal:${report.caseId}:${triggerIds[0] ?? 'none'}`,
    triggerIds,
    cardIds,
    operatorTypes: report.operators.map((op) => op.type),
    previewRefId: report.factualOutcome.previewRefId,
    liveRefId: null,
    queryTextHash: firstQuery ? hashQuery(firstQuery) : null,
    usefulHit: report.usefulHit,
    abstained: report.abstained,
    diagnosableFailure: report.diagnosableFailure
  }
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/**
 * Evaluate VRS-317 harness output into VRS-216 capability decisions.
 * Synthetic evidence can never approve auto_select / auto_display PASS.
 */
export function evaluateScriptureCalibration(
  harness: LiveScriptureHarnessReport
): ScriptureCalibrationEvaluation {
  const falsePromotions = harness.cases.filter(
    (row) => row.visibleCardIdsAtEnd.length > 0 && !row.usefulHit
  ).length
  const wrongLive = harness.cases.filter((row) => row.factualOutcome.liveRefId != null).length
  const diagnosable = harness.cases.filter((row) => row.diagnosableFailure != null).length

  const metrics: ScriptureCalibrationMetrics = {
    caseCount: harness.summary.caseCount,
    usefulHitRate: harness.summary.usefulHitRate,
    abstentionRate: harness.summary.abstentionRate,
    medianTimeToUsefulMs: harness.summary.medianTimeToUsefulMs,
    meanChurnEvents: mean(harness.cases.map((row) => row.churnEvents)),
    falsePromotionRate:
      harness.summary.caseCount === 0 ? 0 : falsePromotions / harness.summary.caseCount,
    wrongLiveRate: harness.summary.caseCount === 0 ? 0 : wrongLive / harness.summary.caseCount,
    diagnosableFailureRate:
      harness.summary.caseCount === 0 ? 0 : diagnosable / harness.summary.caseCount
  }

  const decisions: ScriptureCapabilityDecision[] = (
    Object.keys(SCRIPTURE_AUTOMATION_CALIBRATION.capabilities) as ScriptureAutomationCapability[]
  ).map((capability) => {
    const recorded = SCRIPTURE_AUTOMATION_CALIBRATION.capabilities[capability]
    // Synthetic designation never approves automation; record is the source of truth.
    if (
      SCRIPTURE_AUTOMATION_CALIBRATION.evidenceDesignation === 'synthetic-regression-only' &&
      capability !== 'suggestions_only'
    ) {
      return {
        capability,
        status: 'blocked' as const,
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
    policyVersion: SCRIPTURE_AUTOMATION_POLICY_VERSION,
    evidenceDesignation: SCRIPTURE_AUTOMATION_EVIDENCE_DESIGNATION,
    thresholdAuthority: 'vrs-216',
    metrics,
    decisions,
    causalTraces: harness.cases.map(buildCausalTrace)
  }
}
