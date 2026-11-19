/**
 * Evaluate Service Understanding capability gates (VRS-227).
 *
 * Consumes a harness report JSON + capability policy + thresholds and returns
 * per-capability PASS | BLOCKED | DEFER. Synthetic evidence never enables
 * liveProvisional. Missing metrics never silent-PASS required regressions.
 */

import type {
  ServiceUnderstandingCapabilityGateResult,
  ServiceUnderstandingCapabilityId,
  ServiceUnderstandingCapabilityPolicy,
  ServiceUnderstandingCapabilityPolicyEntry,
  ServiceUnderstandingGateDecision,
  ServiceUnderstandingGateEvaluationResult,
  ServiceUnderstandingGateReportLike,
  ServiceUnderstandingProceduralGateResult,
  ServiceUnderstandingThresholds
} from './types'
import { SERVICE_UNDERSTANDING_CAPABILITIES } from './types'
import { evaluateFailClosed } from './failClosed'

function metricMissing(value: number | null | undefined): boolean {
  return value === null || value === undefined || Number.isNaN(value)
}

function below(value: number | null | undefined, min: number): boolean {
  return metricMissing(value) || (value as number) < min
}

function above(value: number | null | undefined, max: number): boolean {
  return metricMissing(value) || (value as number) > max
}

function evaluatePhase(
  report: ServiceUnderstandingGateReportLike,
  thresholds: ServiceUnderstandingThresholds,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry
): ServiceUnderstandingCapabilityGateResult {
  const evidence: string[] = []
  const t = thresholds.capabilities.phase
  const a = report.aggregate
  let decision: ServiceUnderstandingGateDecision = 'PASS'

  if (
    metricMissing(a.microF1) ||
    metricMissing(a.macroF1) ||
    metricMissing(a.abstentionRecall) ||
    metricMissing(a.boundaryErrorMeanUs)
  ) {
    decision = 'BLOCKED'
    evidence.push('Missing required phase aggregate metrics')
  } else {
    if (below(a.microF1, t.minMicroF1)) {
      decision = 'BLOCKED'
      evidence.push(`microF1 ${a.microF1} < ${t.minMicroF1}`)
    }
    if (below(a.macroF1, t.minMacroF1)) {
      decision = 'BLOCKED'
      evidence.push(`macroF1 ${a.macroF1} < ${t.minMacroF1}`)
    }
    if (below(a.abstentionRecall, t.minAbstentionRecall)) {
      decision = 'BLOCKED'
      evidence.push(`abstentionRecall ${a.abstentionRecall} < ${t.minAbstentionRecall}`)
    }
    if (above(a.boundaryErrorMeanUs, t.maxBoundaryErrorMeanUs)) {
      decision = 'BLOCKED'
      evidence.push(`boundaryErrorMeanUs ${a.boundaryErrorMeanUs} > ${t.maxBoundaryErrorMeanUs}`)
    }
  }

  if (decision === 'PASS') {
    evidence.push(
      `phase metrics meet synthetic floors (microF1=${a.microF1}, macroF1=${a.macroF1})`
    )
  }

  return baseResult('phase', decision, policyEntry, evidence)
}

function evaluateTopics(
  report: ServiceUnderstandingGateReportLike,
  thresholds: ServiceUnderstandingThresholds,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry
): ServiceUnderstandingCapabilityGateResult {
  const evidence: string[] = []
  const t = thresholds.capabilities.topics
  const topic = report.aggregate.topic
  let decision: ServiceUnderstandingGateDecision = 'PASS'

  if (metricMissing(topic.boundaryF1) || metricMissing(topic.labelAccuracy)) {
    decision = 'DEFER'
    evidence.push('Topic metrics absent on report — cannot claim PASS')
  } else {
    if (below(topic.boundaryF1, t.minBoundaryF1)) {
      decision = 'BLOCKED'
      evidence.push(`topic.boundaryF1 ${topic.boundaryF1} < ${t.minBoundaryF1}`)
    }
    if (below(topic.labelAccuracy, t.minLabelAccuracy)) {
      decision = 'BLOCKED'
      evidence.push(`topic.labelAccuracy ${topic.labelAccuracy} < ${t.minLabelAccuracy}`)
    }
  }

  if (decision === 'PASS') {
    evidence.push(
      `topic metrics meet synthetic floors (boundaryF1=${topic.boundaryF1}, labelAccuracy=${topic.labelAccuracy})`
    )
  }

  return baseResult('topics', decision, policyEntry, evidence)
}

function evaluateFacts(
  report: ServiceUnderstandingGateReportLike,
  thresholds: ServiceUnderstandingThresholds,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry
): ServiceUnderstandingCapabilityGateResult {
  const evidence: string[] = []
  const t = thresholds.capabilities.facts
  const extraction = report.aggregate.extraction
  let decision: ServiceUnderstandingGateDecision = 'PASS'

  if (metricMissing(extraction.precision) || metricMissing(extraction.recall)) {
    decision = 'BLOCKED'
    evidence.push('Missing extraction precision/recall')
  } else {
    if (below(extraction.precision, t.minPrecision)) {
      decision = 'BLOCKED'
      evidence.push(`extraction.precision ${extraction.precision} < ${t.minPrecision}`)
    }
    if (below(extraction.recall, t.minRecall)) {
      decision = 'BLOCKED'
      evidence.push(`extraction.recall ${extraction.recall} < ${t.minRecall}`)
    }
  }

  if (decision === 'PASS') {
    evidence.push(
      `extraction metrics meet synthetic floors (precision=${extraction.precision}, recall=${extraction.recall})`
    )
  }

  return baseResult('facts', decision, policyEntry, evidence)
}

function evaluateNotes(
  report: ServiceUnderstandingGateReportLike,
  thresholds: ServiceUnderstandingThresholds,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry
): ServiceUnderstandingCapabilityGateResult {
  const evidence: string[] = []
  const t = thresholds.capabilities.notes
  const notes = report.aggregate.noteEvidence
  let decision: ServiceUnderstandingGateDecision = 'PASS'

  if (metricMissing(notes.citationCoverage) || metricMissing(notes.unsupportedClaimRate)) {
    decision = 'BLOCKED'
    evidence.push('Missing noteEvidence citationCoverage / unsupportedClaimRate')
  } else {
    if (below(notes.citationCoverage, t.minCitationCoverage)) {
      decision = 'BLOCKED'
      evidence.push(
        `noteEvidence.citationCoverage ${notes.citationCoverage} < ${t.minCitationCoverage}`
      )
    }
    if (above(notes.unsupportedClaimRate, t.maxUnsupportedClaimRate)) {
      decision = 'BLOCKED'
      evidence.push(
        `noteEvidence.unsupportedClaimRate ${notes.unsupportedClaimRate} > ${t.maxUnsupportedClaimRate}`
      )
    }
  }

  if (decision === 'PASS') {
    evidence.push(
      `noteEvidence regression floors met (citationCoverage=${notes.citationCoverage}, unsupportedClaimRate=${notes.unsupportedClaimRate})`
    )
  }

  return baseResult('notes', decision, policyEntry, evidence)
}

function evaluateDeferredCapability(
  capability: ServiceUnderstandingCapabilityId,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry,
  reason: string
): ServiceUnderstandingCapabilityGateResult {
  return baseResult(capability, 'DEFER', policyEntry, [reason])
}

function evaluateLiveProvisional(
  policy: ServiceUnderstandingCapabilityPolicy,
  thresholds: ServiceUnderstandingThresholds,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry,
  options?: { liveGatePass?: boolean; liveProvisionalEnabled?: boolean }
): ServiceUnderstandingCapabilityGateResult {
  const evidence: string[] = []
  const liveGatePass = options?.liveGatePass === true
  const liveEnabled = options?.liveProvisionalEnabled === true

  // Hard force: VRS-227 never enables live provisional from synthetic evidence.
  if (policy.vrs227.forceLiveProvisionalBlocked || !thresholds.liveProvisional.allowPass) {
    evidence.push('forceLiveProvisionalBlocked / allowPass=false')
    if (liveEnabled) {
      evidence.push('liveProvisionalEnabled const must remain false')
    }
    if (liveGatePass) {
      evidence.push('Ignoring liveGatePass override while forceLiveProvisionalBlocked is set')
    }
    return baseResult('liveProvisional', 'BLOCKED', policyEntry, evidence)
  }

  if (!liveGatePass || !policy.vrs227.approvedLiveProvisional || liveEnabled !== true) {
    evidence.push('Independent live gate not approved')
    return baseResult('liveProvisional', 'BLOCKED', policyEntry, evidence)
  }

  evidence.push('Independent live gate approved (unexpected in VRS-227 freeze)')
  return baseResult('liveProvisional', 'PASS', policyEntry, evidence)
}

function evaluateReview(
  policy: ServiceUnderstandingCapabilityPolicy,
  thresholds: ServiceUnderstandingThresholds,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry,
  capabilityRows: ServiceUnderstandingCapabilityGateResult[]
): ServiceUnderstandingCapabilityGateResult {
  const evidence: string[] = []
  const failClosed = evaluateFailClosed({
    capabilities: [
      ...capabilityRows.filter((row) => row.capability !== 'review'),
      { capability: 'review', decision: 'PASS' }
    ],
    factualReviewGatedOffByCapabilityFailure:
      policy.failClosed.factualReviewGatedOffByCapabilityFailure
  })

  evidence.push(...failClosed.evidence)

  if (thresholds.review.requireFactualReviewUsableWhenInterpretedBlocked) {
    if (!failClosed.factualReviewUsable) {
      return baseResult('review', 'BLOCKED', policyEntry, evidence)
    }
  }

  if (policy.failClosed.factualReviewGatedOffByCapabilityFailure) {
    evidence.push('Policy incorrectly gates factual review off on capability failure')
    return baseResult('review', 'BLOCKED', policyEntry, evidence)
  }

  evidence.push('Factual transcript/event review path remains usable (fail-closed)')
  return baseResult('review', 'PASS', policyEntry, evidence)
}

function baseResult(
  capability: ServiceUnderstandingCapabilityId,
  decision: ServiceUnderstandingGateDecision,
  policyEntry: ServiceUnderstandingCapabilityPolicyEntry,
  evidence: string[]
): ServiceUnderstandingCapabilityGateResult {
  return {
    capability,
    decision,
    policyDecision: policyEntry.decision,
    evidenceDesignation: policyEntry.evidenceDesignation,
    claimedShippable: policyEntry.claimedShippable,
    requiredSyntheticRegression: policyEntry.requiredSyntheticRegression,
    safeDefault: policyEntry.safeDefault,
    evidence,
    rationale: policyEntry.rationale
  }
}

export function evaluateServiceUnderstandingGates(input: {
  report: ServiceUnderstandingGateReportLike
  policy: ServiceUnderstandingCapabilityPolicy
  thresholds: ServiceUnderstandingThresholds
  /** Test-only overrides — production CLI never passes these as enabling live. */
  liveGatePass?: boolean
  liveProvisionalEnabled?: boolean
}): ServiceUnderstandingGateEvaluationResult {
  const { report, policy, thresholds } = input
  const exitReasons: string[] = []

  if (policy.vrs227.requireExactPolicyVersion && policy.policyVersion !== 'v1') {
    exitReasons.push(`Unexpected policyVersion ${policy.policyVersion}`)
  }

  const phase = evaluatePhase(report, thresholds, policy.capabilities.phase)
  const timeline = evaluateDeferredCapability(
    'timeline',
    policy.capabilities.timeline,
    'No harness aggregate for timeline — procedural/field DEFER'
  )
  const planAlignment = evaluateDeferredCapability(
    'planAlignment',
    policy.capabilities.planAlignment,
    'No harness aggregate for planAlignment — procedural/field DEFER'
  )
  const topics = evaluateTopics(report, thresholds, policy.capabilities.topics)
  const facts = evaluateFacts(report, thresholds, policy.capabilities.facts)
  const notes = evaluateNotes(report, thresholds, policy.capabilities.notes)
  const liveProvisional = evaluateLiveProvisional(
    policy,
    thresholds,
    policy.capabilities.liveProvisional,
    {
      liveGatePass: input.liveGatePass,
      liveProvisionalEnabled: input.liveProvisionalEnabled
    }
  )

  const partial = [phase, timeline, planAlignment, topics, facts, notes, liveProvisional]
  const review = evaluateReview(policy, thresholds, policy.capabilities.review, partial)

  const capabilities: ServiceUnderstandingCapabilityGateResult[] = [...partial, review]

  // Stable capability order
  capabilities.sort(
    (a, b) =>
      SERVICE_UNDERSTANDING_CAPABILITIES.indexOf(a.capability) -
      SERVICE_UNDERSTANDING_CAPABILITIES.indexOf(b.capability)
  )

  const failClosed = evaluateFailClosed({
    capabilities,
    factualReviewGatedOffByCapabilityFailure:
      policy.failClosed.factualReviewGatedOffByCapabilityFailure
  })

  const proceduralGates: ServiceUnderstandingProceduralGateResult[] = Object.entries(
    policy.proceduralGates
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({
      id,
      decision: entry.decision,
      rationale: entry.rationale
    }))

  if (liveProvisional.decision === 'PASS') {
    exitReasons.push('liveProvisional must not PASS under VRS-227 freeze')
  }
  if (input.liveProvisionalEnabled === true) {
    exitReasons.push('liveProvisionalEnabled const must remain false')
  }
  if (!failClosed.factualReviewUsable) {
    exitReasons.push('Fail-closed violation: factual review not usable')
  }

  for (const row of capabilities) {
    if (row.requiredSyntheticRegression && row.decision !== 'PASS') {
      exitReasons.push(
        `Required synthetic regression failed for ${row.capability}: ${row.decision}`
      )
    }
    if (row.claimedShippable && row.policyDecision === 'PASS' && row.decision === 'BLOCKED') {
      exitReasons.push(
        `Claimed-shippable capability ${row.capability} evaluated BLOCKED (policy expected PASS)`
      )
    }
    // Policy says BLOCKED but metrics unexpectedly PASS — still OK for topics (honest upgrade path)
    // Live provisional never allowed to PASS (handled above)
  }

  // Policy/record consistency: liveProvisional policy decision must be BLOCKED
  if (policy.capabilities.liveProvisional.decision !== 'BLOCKED') {
    exitReasons.push('Policy must declare liveProvisional.decision=BLOCKED')
  }
  if (policy.vrs227.approvedLiveProvisional) {
    exitReasons.push('Policy must keep approvedLiveProvisional=false')
  }

  return {
    policyVersion: policy.policyVersion,
    thresholdsVersion: thresholds.thresholdsVersion,
    evidenceDesignation: policy.evidenceDesignation,
    pins: policy.pins,
    capabilities,
    proceduralGates,
    failClosed,
    exitNonZero: exitReasons.length > 0,
    exitReasons
  }
}
