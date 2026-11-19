/**
 * Evaluate post-service speaker recognition capability gates (VRS-279).
 *
 * Synthetic evidence never fabricates packaged OS PASS, real-model PASS, or
 * live-recognition PASS. Any adapter that reports `ok` / `PASS` on
 * `real_model_shipped`, `hash_embedding_stub`, or `enrollment_agg_stub` is
 * a hard failure — the app does not ship a real recognition model, and
 * stubs are not a recognition capability.
 *
 * Recognition capability remains BLOCKED whenever no shippable non-manual
 * profile PASSes. VRS-280 must consult `recognitionCapability` before
 * exposing any enrolment or scoring surface to the reviewer.
 */

import {
  SELECTED_SPEAKER_RECOGNITION_PROFILE,
  SPEAKER_RECOGNITION_PROFILE_IDS,
  type SpeakerRecognitionProfileId
} from '../../../../src/shared/speakerRecognition/recognitionProfile'
import type {
  SpeakerRecognitionAdapterReportRow,
  SpeakerRecognitionCapabilityGateResult,
  SpeakerRecognitionCapabilityPolicy,
  SpeakerRecognitionCapabilityPolicyEntry,
  SpeakerRecognitionGateDecision,
  SpeakerRecognitionGateEvaluationResult,
  SpeakerRecognitionGateReportLike,
  SpeakerRecognitionProceduralGateResult,
  SpeakerRecognitionProfileThresholds,
  SpeakerRecognitionThresholds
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
  capability: SpeakerRecognitionProfileId,
  decision: SpeakerRecognitionGateDecision,
  policyEntry: SpeakerRecognitionCapabilityPolicyEntry,
  evidence: string[]
): SpeakerRecognitionCapabilityGateResult {
  return {
    capability,
    decision,
    policyDecision: policyEntry.decision,
    evidence
  }
}

function rowFor(
  report: SpeakerRecognitionGateReportLike,
  profileId: SpeakerRecognitionProfileId
): SpeakerRecognitionAdapterReportRow | undefined {
  return report.rows.find((row) => row.profileId === profileId)
}

function evaluateManualBaseline(
  report: SpeakerRecognitionGateReportLike,
  thresholds: SpeakerRecognitionProfileThresholds,
  policyEntry: SpeakerRecognitionCapabilityPolicyEntry
): SpeakerRecognitionCapabilityGateResult {
  const evidence: string[] = []
  const row = rowFor(report, 'manual_baseline')
  if (!row) {
    return baseResult('manual_baseline', 'BLOCKED', policyEntry, [
      'No adapter row for manual_baseline'
    ])
  }

  let decision: SpeakerRecognitionGateDecision = 'PASS'

  if (row.status !== 'ok' && row.status !== 'PASS') {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline status=${row.status}`)
  }
  if (above(row.far, thresholds.maxFar)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline far ${row.far} > ${thresholds.maxFar}`)
  }
  if (above(row.frr, thresholds.maxFrr)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline frr ${row.frr} > ${thresholds.maxFrr}`)
  }
  if (above(row.eer, thresholds.maxEer)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline eer ${row.eer} > ${thresholds.maxEer}`)
  }
  if (below(row.top1, thresholds.minTop1)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline top1 ${row.top1} < ${thresholds.minTop1}`)
  }
  if (below(row.top5, thresholds.minTop5)) {
    decision = 'BLOCKED'
    evidence.push(`manual_baseline top5 ${row.top5} < ${thresholds.minTop5}`)
  }
  if (below(row.openSetUnknownReject, thresholds.minOpenSetUnknownReject)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline openSetUnknownReject ${row.openSetUnknownReject} < ${thresholds.minOpenSetUnknownReject}`
    )
  }
  if (above(row.openSetUnknownFalseAccept, thresholds.maxOpenSetUnknownFalseAccept)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline openSetUnknownFalseAccept ${row.openSetUnknownFalseAccept} > ${thresholds.maxOpenSetUnknownFalseAccept}`
    )
  }
  if (above(row.calibrationError, thresholds.maxCalibrationError)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline calibrationError ${row.calibrationError} > ${thresholds.maxCalibrationError}`
    )
  }
  if (above(row.sessionDrift, thresholds.maxSessionDrift)) {
    decision = 'BLOCKED'
    evidence.push(
      `manual_baseline sessionDrift ${row.sessionDrift} > ${thresholds.maxSessionDrift}`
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
  if (!row.templatesDeletedAfterRun) {
    decision = 'BLOCKED'
    evidence.push('manual_baseline templates must be deleted after run (deleteTemplate contract)')
  }

  if (decision === 'PASS') {
    evidence.push(
      `manual_baseline meets synthetic floors across ${row.trialsScored} trials over ${row.enrolledSpeakers} enrolled speakers; breakdowns=${row.breakdowns.length}`
    )
  }

  return baseResult('manual_baseline', decision, policyEntry, evidence)
}

function evaluateStub(
  profileId: 'hash_embedding_stub' | 'enrollment_agg_stub',
  report: SpeakerRecognitionGateReportLike,
  thresholds: SpeakerRecognitionThresholds,
  policyEntry: SpeakerRecognitionCapabilityPolicyEntry
): SpeakerRecognitionCapabilityGateResult {
  const evidence: string[] = []
  const row = rowFor(report, profileId)
  const expect = thresholds.stubs[profileId].expectStatus
  let decision: SpeakerRecognitionGateDecision = expect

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
      `${profileId} must not PASS without a real speaker representation, drift + open-set evidence, and packaging soak`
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

  if (!row.templatesDeletedAfterRun) {
    decision = 'BLOCKED'
    evidence.push(`${profileId} templates must be deleted after run (deleteTemplate contract)`)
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
  report: SpeakerRecognitionGateReportLike,
  thresholds: SpeakerRecognitionThresholds,
  policyEntry: SpeakerRecognitionCapabilityPolicyEntry
): SpeakerRecognitionCapabilityGateResult {
  const evidence: string[] = []
  const row = rowFor(report, 'real_model_shipped')
  const expect = thresholds.stubs.real_model_shipped.expectStatus
  let decision: SpeakerRecognitionGateDecision = expect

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
      'real_model_shipped must not PASS — no real speaker recognition model is present in the app'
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
  policy: SpeakerRecognitionCapabilityPolicy
): SpeakerRecognitionProceduralGateResult[] {
  return Object.entries(policy.proceduralGates).map(([id, entry]) => ({
    id,
    decision: entry.decision,
    evidence: [entry.rationale]
  }))
}

function evaluatePrivacy(
  report: SpeakerRecognitionGateReportLike,
  policy: SpeakerRecognitionCapabilityPolicy
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!report.privacy.forbidAudioOffDevice) {
    reasons.push('Report must assert forbidAudioOffDevice')
  }
  if (!report.privacy.forbidEmbeddingOffDevice) {
    reasons.push('Report must assert forbidEmbeddingOffDevice')
  }
  if (!report.privacy.forbidTemplateOffDevice) {
    reasons.push('Report must assert forbidTemplateOffDevice')
  }
  if (!report.privacy.forbidTemplateInTelemetryOrExport) {
    reasons.push('Report must assert forbidTemplateInTelemetryOrExport')
  }
  if (!report.privacy.requiresVoiceEnrollmentConsent) {
    reasons.push('Report must assert requiresVoiceEnrollmentConsent')
  }
  if (!report.privacy.requiresRetainedRecordingOptIn) {
    reasons.push('Report must assert requiresRetainedRecordingOptIn')
  }
  if (report.privacy.liveRecognitionAllowed) {
    reasons.push('Live recognition is not allowed (VRS-279); report claims otherwise')
  }
  if (report.privacy.leakGuardTripped) {
    reasons.push('Privacy leak guard tripped during harness run')
  }
  if (report.privacy.templateVectorLeakedInReport) {
    reasons.push('Report leaked a template vector — templates must stay harness-local')
  }
  if (
    !policy.privacy.forbidAudioOffDevice ||
    !policy.privacy.forbidEmbeddingOffDevice ||
    !policy.privacy.forbidTemplateOffDevice ||
    !policy.privacy.forbidTemplateInTelemetryOrExport
  ) {
    reasons.push('Policy privacy contract broken')
  }
  if (policy.privacy.liveRecognitionAllowed) {
    reasons.push('Policy must forbid live recognition')
  }
  return { ok: reasons.length === 0, reasons }
}

function evaluateAllocation(
  report: SpeakerRecognitionGateReportLike,
  policy: SpeakerRecognitionCapabilityPolicy,
  thresholds: SpeakerRecognitionThresholds
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!report.allocation.forbidRendererOrLiveExecution) {
    reasons.push('Report must assert forbidRendererOrLiveExecution')
  }
  if (report.allocation.attemptedRendererOrLiveExecution) {
    reasons.push('Harness attempted recognition on renderer/Live — forbidden')
  }
  if (report.allocation.maxEnrolledSpeakersObserved > thresholds.allocation.maxEnrolledSpeakers) {
    reasons.push(
      `maxEnrolledSpeakersObserved ${report.allocation.maxEnrolledSpeakersObserved} > ${thresholds.allocation.maxEnrolledSpeakers}`
    )
  }
  if (report.allocation.totalTrialsObserved > thresholds.allocation.maxTrialsPerRun) {
    reasons.push(
      `totalTrialsObserved ${report.allocation.totalTrialsObserved} > ${thresholds.allocation.maxTrialsPerRun}`
    )
  }
  if (!policy.allocation.forbidRendererOrLiveExecution) {
    reasons.push('Policy allocation contract broken')
  }
  return { ok: reasons.length === 0, reasons }
}

export function evaluateRecognitionGates(options: {
  report: SpeakerRecognitionGateReportLike
  policy: SpeakerRecognitionCapabilityPolicy
  thresholds: SpeakerRecognitionThresholds
}): SpeakerRecognitionGateEvaluationResult {
  const { report, policy, thresholds } = options
  const exitReasons: string[] = []
  const capabilities: SpeakerRecognitionCapabilityGateResult[] = []

  for (const profileId of SPEAKER_RECOGNITION_PROFILE_IDS) {
    const policyEntry = policy.capabilities[profileId]
    if (profileId === 'manual_baseline') {
      capabilities.push(
        evaluateManualBaseline(report, thresholds.profiles.manual_baseline, policyEntry)
      )
    } else if (profileId === 'hash_embedding_stub' || profileId === 'enrollment_agg_stub') {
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
    // Fabricated PASS on any non-shippable profile is a hard failure —
    // inspect both the evaluated capability decision AND the raw adapter
    // report status. Stubs with requiredSyntheticRegression=false would
    // otherwise downgrade to BLOCKED without flipping exitNonZero.
    if (
      row.capability === 'hash_embedding_stub' ||
      row.capability === 'enrollment_agg_stub' ||
      row.capability === 'real_model_shipped'
    ) {
      if (row.decision === 'PASS') {
        exitReasons.push(
          `${row.capability} must not PASS without drift + open-set + packaging + accuracy evidence`
        )
      }
      const fabricated = report.rows.some(
        (r) => r.profileId === row.capability && (r.status === 'ok' || r.status === 'PASS')
      )
      if (fabricated) {
        exitReasons.push(
          `${row.capability} adapter must not report ok/PASS — fabricated recognition success`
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
  if (policy.selectedDefault.profile !== SELECTED_SPEAKER_RECOGNITION_PROFILE.selectedProfile) {
    exitReasons.push(
      `Policy selectedDefault.profile (${policy.selectedDefault.profile}) diverges from SELECTED_SPEAKER_RECOGNITION_PROFILE (${SELECTED_SPEAKER_RECOGNITION_PROFILE.selectedProfile})`
    )
  }
  if (
    policy.selectedDefault.recognitionCapability !==
    SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability
  ) {
    exitReasons.push(
      `Policy selectedDefault.recognitionCapability (${policy.selectedDefault.recognitionCapability}) diverges from SELECTED_SPEAKER_RECOGNITION_PROFILE (${SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability})`
    )
  }
  if (
    policy.selectedDefault.manualAssignmentFallback !==
    SELECTED_SPEAKER_RECOGNITION_PROFILE.manualAssignmentFallback
  ) {
    exitReasons.push('Policy manualAssignmentFallback diverges from selected profile constant')
  }

  // If capability is BLOCKED (v1 default), no non-manual profile may PASS.
  if (SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability === 'BLOCKED') {
    for (const row of capabilities) {
      if (row.capability !== 'manual_baseline' && row.decision === 'PASS') {
        exitReasons.push(
          `recognitionCapability=BLOCKED but ${row.capability} claims PASS — the constant and gate results diverge`
        )
      }
    }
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
    selectedProfile: SELECTED_SPEAKER_RECOGNITION_PROFILE.selectedProfile,
    recognitionCapability: SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability,
    manualAssignmentFallback: SELECTED_SPEAKER_RECOGNITION_PROFILE.manualAssignmentFallback
  }
}
