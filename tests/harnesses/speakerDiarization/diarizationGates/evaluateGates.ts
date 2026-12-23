/**
 * Evaluate post-service speaker diarization capability gates (VRS-275).
 *
 * Synthetic evidence never fabricates packaged OS PASS, real-model PASS, or
 * live-diarization PASS. Any adapter that reports 'ok' / 'PASS' on
 * `real_model_shipped` is a hard failure — the app does not ship a real model.
 */

import {
  DIARIZATION_PROFILE_IDS,
  SELECTED_DIARIZATION_PROFILE,
  type DiarizationProfileId
} from '../../../../src/shared/speakerDiarization/diarizationProfile'
import type {
  DiarizationAdapterReportRow,
  DiarizationCapabilityGateResult,
  DiarizationCapabilityPolicy,
  DiarizationCapabilityPolicyEntry,
  DiarizationGateDecision,
  DiarizationGateEvaluationResult,
  DiarizationGateReportLike,
  DiarizationProceduralGateResult,
  DiarizationProfileThresholds,
  DiarizationThresholds
} from './types'

function metricMissing(value: number | null | undefined): boolean {
  return value === null || value === undefined || Number.isNaN(value)
}

function above(value: number | null | undefined, max: number): boolean {
  return metricMissing(value) || (value as number) > max
}

function below(value: number | null | undefined, min: number): boolean {
  return metricMissing(value) || (value as number) < min
}

function baseResult(
  capability: DiarizationProfileId,
  decision: DiarizationGateDecision,
  policyEntry: DiarizationCapabilityPolicyEntry,
  evidence: string[]
): DiarizationCapabilityGateResult {
  return {
    capability,
    decision,
    policyDecision: policyEntry.decision,
    evidence
  }
}

function rowFor(
  report: DiarizationGateReportLike,
  profileId: DiarizationProfileId
): DiarizationAdapterReportRow | undefined {
  return report.rows.find((row) => row.profileId === profileId)
}

function evaluateManualBaseline(
  report: DiarizationGateReportLike,
  thresholds: DiarizationProfileThresholds,
  policyEntry: DiarizationCapabilityPolicyEntry
): DiarizationCapabilityGateResult {
  const evidence: string[] = []
  const row = rowFor(report, 'manual_baseline')
  if (!row) {
    return baseResult('manual_baseline', 'BLOCKED', policyEntry, [
      'No adapter row for manual_baseline'
    ])
  }

  let decision: DiarizationGateDecision = 'PASS'

  if (row.status !== 'ok' && row.status !== 'PASS') {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline status=${row.status}`)
  }
  if (above(row.der, thresholds.maxDer)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline der ${row.der} > ${thresholds.maxDer}`)
  }
  if (above(row.confusion, thresholds.maxConfusion)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline confusion ${row.confusion} > ${thresholds.maxConfusion}`)
  }
  if (above(row.overlapMissRate, thresholds.maxOverlapMissRate)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline overlapMissRate ${row.overlapMissRate} > ${thresholds.maxOverlapMissRate}`
    )
  }
  if (below(row.abstentionOnNonSpeech, thresholds.minAbstentionOnNonSpeech)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline abstentionOnNonSpeech ${row.abstentionOnNonSpeech} < ${thresholds.minAbstentionOnNonSpeech}`
    )
  }
  if (above(row.alignmentErrorMs, thresholds.maxAlignmentErrorMs)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline alignmentErrorMs ${row.alignmentErrorMs} > ${thresholds.maxAlignmentErrorMs}`
    )
  }
  if (
    above(row.processingLatencyMsPerAudioSecP95, thresholds.maxProcessingLatencyMsPerAudioSecP95)
  ) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline processingLatencyMsPerAudioSecP95 ${row.processingLatencyMsPerAudioSecP95} > ${thresholds.maxProcessingLatencyMsPerAudioSecP95}`
    )
  }
  if (above(row.rssBytes, thresholds.maxRssBytes)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline rssBytes ${row.rssBytes} > ${thresholds.maxRssBytes}`)
  }
  if (above(row.diskBytes, thresholds.maxDiskBytes)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline diskBytes ${row.diskBytes} > ${thresholds.maxDiskBytes}`)
  }
  if (above(row.packageDeltaBytes, thresholds.maxPackageDeltaBytes)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline packageDeltaBytes ${row.packageDeltaBytes} > ${thresholds.maxPackageDeltaBytes}`
    )
  }

  if (decision === 'PASS') {
    evidence.push(
      `manual_baseline meets synthetic floors across ${row.sessionsScored} scored sessions; breakdowns=${row.breakdowns.length}`
    )
  }

  return baseResult('manual_baseline', decision, policyEntry, evidence)
}

function evaluateStub(
  profileId: 'energy_vad_heuristic' | 'agglomerative_local_stub',
  report: DiarizationGateReportLike,
  thresholds: DiarizationThresholds,
  policyEntry: DiarizationCapabilityPolicyEntry
): DiarizationCapabilityGateResult {
  const evidence: string[] = []
  const row = rowFor(report, profileId)
  const expect = thresholds.stubs[profileId].expectStatus
  let decision: DiarizationGateDecision = expect

  if (!row) {
    return baseResult(profileId, 'BLOCKED', policyEntry, [
      `${profileId} adapter did not report status`
    ])
  }

  const status = row.status === 'ok' ? 'PASS' : row.status
  const adapterFabricatedPass = status === 'PASS'
  if (adapterFabricatedPass) {
    decision = 'BLOCKED'
    evidence.push(
      `${profileId} must not PASS without packaging-safe accuracy evidence and integration soak`
    )
  } else if (status !== 'UNAVAILABLE' && status !== 'BLOCKED' && status !== 'DEFER') {
    decision = 'BLOCKED'
    evidence.push(`${profileId} unexpected status=${status}`)
  } else {
    evidence.push(
      `${profileId} status=${status}${row.unavailableReason ? `: ${row.unavailableReason}` : ''}`
    )
    decision = status
  }

  // Policy decision governs the recorded outcome so callers cannot silently
  // promote a stub even if the adapter reports DEFER.
  if (policyEntry.decision === 'DEFER') {
    decision = adapterFabricatedPass ? 'BLOCKED' : 'DEFER'
  } else if (policyEntry.decision === 'BLOCKED') {
    decision = 'BLOCKED'
  }

  return baseResult(profileId, decision, policyEntry, evidence)
}

function evaluateRealModel(
  report: DiarizationGateReportLike,
  thresholds: DiarizationThresholds,
  policyEntry: DiarizationCapabilityPolicyEntry
): DiarizationCapabilityGateResult {
  const evidence: string[] = []
  const row = rowFor(report, 'real_model_shipped')
  const expect = thresholds.stubs.real_model_shipped.expectStatus
  let decision: DiarizationGateDecision = expect

  if (!row) {
    return baseResult('real_model_shipped', 'BLOCKED', policyEntry, [
      'real_model_shipped adapter did not report status'
    ])
  }

  const status = row.status === 'ok' ? 'PASS' : row.status
  const adapterFabricatedPass = status === 'PASS'
  if (adapterFabricatedPass) {
    decision = 'BLOCKED'
    evidence.push(
      'real_model_shipped must not PASS — synthetic fixtures cannot qualify the optional production pack'
    )
  } else if (status !== 'UNAVAILABLE' && status !== 'BLOCKED') {
    decision = 'BLOCKED'
    evidence.push(`real_model_shipped unexpected status=${status}`)
  } else {
    evidence.push(
      `real_model_shipped status=${status}${row.unavailableReason ? `: ${row.unavailableReason}` : ''}`
    )
    decision = status
  }

  if (policyEntry.decision === 'UNAVAILABLE' || policyEntry.decision === 'BLOCKED') {
    decision = adapterFabricatedPass ? 'BLOCKED' : policyEntry.decision
  }

  return baseResult('real_model_shipped', decision, policyEntry, evidence)
}

function evaluateProcedural(
  policy: DiarizationCapabilityPolicy
): DiarizationProceduralGateResult[] {
  return Object.entries(policy.proceduralGates).map(([id, entry]) => ({
    id,
    decision: entry.decision,
    evidence: [entry.rationale]
  }))
}

function evaluatePrivacy(
  report: DiarizationGateReportLike,
  policy: DiarizationCapabilityPolicy
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!report.privacy.forbidAudioOffDevice) {
    reasons.push('Report must assert forbidAudioOffDevice')
  }
  if (!report.privacy.forbidEmbeddingOffDevice) {
    reasons.push('Report must assert forbidEmbeddingOffDevice')
  }
  if (!report.privacy.requiresRetainedRecordingOptIn) {
    reasons.push('Report must assert requiresRetainedRecordingOptIn')
  }
  if (report.privacy.liveDiarizationAllowed) {
    reasons.push('Live diarization is not allowed (VRS-275); report claims otherwise')
  }
  if (report.privacy.leakGuardTripped) {
    reasons.push('Privacy leak guard tripped during harness run')
  }
  if (!policy.privacy.forbidAudioOffDevice || !policy.privacy.forbidEmbeddingOffDevice) {
    reasons.push('Policy privacy contract broken')
  }
  if (policy.privacy.liveDiarizationAllowed) {
    reasons.push('Policy must forbid live diarization')
  }
  return { ok: reasons.length === 0, reasons }
}

function evaluateAllocation(
  report: DiarizationGateReportLike,
  policy: DiarizationCapabilityPolicy,
  thresholds: DiarizationThresholds
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!report.allocation.forbidRendererOrLiveExecution) {
    reasons.push('Report must assert forbidRendererOrLiveExecution')
  }
  if (report.allocation.attemptedRendererOrLiveExecution) {
    reasons.push('Harness attempted diarization on renderer/Live — forbidden')
  }
  if (report.allocation.maxSpeakersObserved > thresholds.allocation.maxSpeakersPerSession) {
    reasons.push(
      `maxSpeakersObserved ${report.allocation.maxSpeakersObserved} > ${thresholds.allocation.maxSpeakersPerSession}`
    )
  }
  if (!policy.allocation.forbidRendererOrLiveExecution) {
    reasons.push('Policy allocation contract broken')
  }
  return { ok: reasons.length === 0, reasons }
}

export function evaluateDiarizationGates(options: {
  report: DiarizationGateReportLike
  policy: DiarizationCapabilityPolicy
  thresholds: DiarizationThresholds
}): DiarizationGateEvaluationResult {
  const { report, policy, thresholds } = options
  const exitReasons: string[] = []
  const capabilities: DiarizationCapabilityGateResult[] = []

  for (const profileId of DIARIZATION_PROFILE_IDS) {
    const policyEntry = policy.capabilities[profileId]
    if (profileId === 'manual_baseline') {
      capabilities.push(
        evaluateManualBaseline(report, thresholds.profiles.manual_baseline, policyEntry)
      )
    } else if (profileId === 'energy_vad_heuristic' || profileId === 'agglomerative_local_stub') {
      capabilities.push(evaluateStub(profileId, report, thresholds, policyEntry))
    } else {
      capabilities.push(evaluateRealModel(report, thresholds, policyEntry))
    }
  }

  const proceduralGates = evaluateProcedural(policy)
  const privacy = evaluatePrivacy(report, policy)
  const allocation = evaluateAllocation(report, policy, thresholds)

  for (const row of capabilities) {
    const policyEntry = policy.capabilities[row.capability]
    if (policyEntry.requiredSyntheticRegression && row.decision === 'BLOCKED') {
      exitReasons.push(`Required synthetic regression failed: ${row.capability}`)
    }
    if (
      policyEntry.claimedShippable &&
      row.decision !== 'PASS' &&
      policyEntry.requiredSyntheticRegression
    ) {
      exitReasons.push(`Claimed-shippable profile did not PASS: ${row.capability}`)
    }
    // Fabricated PASS on any non-shippable profile is a hard failure.
    if (
      (row.capability === 'energy_vad_heuristic' ||
        row.capability === 'agglomerative_local_stub' ||
        row.capability === 'real_model_shipped') &&
      row.decision === 'PASS'
    ) {
      exitReasons.push(`${row.capability} must not PASS without packaging + accuracy evidence`)
    }
    if (row.capability === 'real_model_shipped') {
      const fabricated = report.rows.some(
        (r) => r.profileId === row.capability && (r.status === 'ok' || r.status === 'PASS')
      )
      if (fabricated) {
        exitReasons.push(
          'real_model_shipped adapter must remain UNAVAILABLE — no field qualification in this harness'
        )
      }
    }
  }

  if (!privacy.ok) {
    exitReasons.push(...privacy.reasons)
  }
  if (!allocation.ok) {
    exitReasons.push(...allocation.reasons)
  }

  // Frozen selection must match the module constant even in tests: prevents
  // silent drift between policy JSON and shared code.
  if (policy.selectedDefault.profile !== SELECTED_DIARIZATION_PROFILE.selectedProfile) {
    exitReasons.push(
      `Policy selectedDefault.profile (${policy.selectedDefault.profile}) diverges from SELECTED_DIARIZATION_PROFILE (${SELECTED_DIARIZATION_PROFILE.selectedProfile})`
    )
  }
  if (
    policy.selectedDefault.manualAssignmentFallback !==
    SELECTED_DIARIZATION_PROFILE.manualAssignmentFallback
  ) {
    exitReasons.push('Policy manualAssignmentFallback diverges from selected profile constant')
  }

  return {
    schemaVersion: 1,
    policyVersion: policy.policyVersion,
    thresholdsVersion: thresholds.thresholdsVersion,
    capabilities,
    proceduralGates,
    privacyOk: privacy.ok,
    allocationOk: allocation.ok,
    exitNonZero: exitReasons.length > 0,
    exitReasons,
    selectedProfile: SELECTED_DIARIZATION_PROFILE.selectedProfile,
    manualAssignmentFallback: SELECTED_DIARIZATION_PROFILE.manualAssignmentFallback
  }
}
