/**
 * VRS-326 — Evaluate Epic 33 professional-outputs capability gates.
 *
 * Consumes a `Epic33VerificationReport` (synthetic concurrent / fault / virtual-clock
 * evidence + optional operator platform / six-hour records) plus versioned policy +
 * thresholds. Never fabricates packaged PASS: packaged OS and sustainedSixHour remain
 * DEFER unless matching operator records report checklistPass=true.
 */

import { EPIC33_CAPABILITIES, EPIC33_PACKAGED_OS_IDS } from './types'
import type {
  Epic33CapabilityGateResult,
  Epic33CapabilityId,
  Epic33CapabilityPolicy,
  Epic33CapabilityPolicyEntry,
  Epic33GateDecision,
  Epic33GateEvaluationResult,
  Epic33PackagedOsId,
  Epic33PlatformRecord,
  Epic33ProceduralGateResult,
  Epic33SixHourRecord,
  Epic33Thresholds,
  Epic33VerificationReport
} from './types'
import { evaluateEpic33FailClosed } from './failClosed'

function baseCapability(
  capability: Epic33CapabilityId,
  decision: Epic33GateDecision,
  policyEntry: Epic33CapabilityPolicyEntry,
  evidence: string[]
): Epic33CapabilityGateResult {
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

function evaluateCore(
  report: Epic33VerificationReport,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.core

  if (!summary.audiencePayloadOk) {
    decision = 'BLOCKED'
    evidence.push('core.audiencePayloadOk=false')
  } else {
    evidence.push('audiencePayloadOk=true')
  }
  if (summary.blockingCore !== false) {
    decision = 'BLOCKED'
    evidence.push('core.blockingCore must be false (invariant)')
  }
  return baseCapability('corePresentation', decision, entry, evidence)
}

function evaluateStage(
  report: Epic33VerificationReport,
  thresholds: Epic33Thresholds,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.stage

  if (summary.routesSimulated < 1) {
    decision = 'BLOCKED'
    evidence.push('stage.routesSimulated < 1')
  }
  if (summary.maxPayloadBuildMs > thresholds.stage.maxPayloadBuildMs) {
    decision = 'BLOCKED'
    evidence.push(
      `stage.maxPayloadBuildMs ${summary.maxPayloadBuildMs} > ${thresholds.stage.maxPayloadBuildMs}`
    )
  }
  if (!summary.audienceIsolated) {
    decision = 'BLOCKED'
    evidence.push('stage.audienceIsolated=false')
  }
  if (decision === 'PASS') {
    evidence.push(
      `routes=${summary.routesSimulated} maxPayloadBuildMs=${summary.maxPayloadBuildMs}`
    )
  }
  return baseCapability('stage', decision, entry, evidence)
}

function evaluateNdi(
  report: Epic33VerificationReport,
  thresholds: Epic33Thresholds,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.ndi

  if (summary.honestUnavailable) {
    evidence.push('ndi.honestUnavailable=true (not fabricated PASS — optional BLOCKED)')
    return baseCapability('ndi', 'BLOCKED', entry, evidence)
  }

  const total = summary.framesAccepted + summary.framesDropped
  const dropRatio = total === 0 ? 1 : summary.framesDropped / total
  if (summary.framesAccepted === 0) {
    decision = 'BLOCKED'
    evidence.push('ndi.framesAccepted=0')
  }
  if (dropRatio > thresholds.ndi.maxDroppedFrameRatio) {
    decision = 'BLOCKED'
    evidence.push(`ndi.droppedFrameRatio ${dropRatio} > ${thresholds.ndi.maxDroppedFrameRatio}`)
  }
  if (summary.intervalMsP95 > thresholds.ndi.maxIntervalMsP95) {
    decision = 'BLOCKED'
    evidence.push(`ndi.intervalMsP95 ${summary.intervalMsP95} > ${thresholds.ndi.maxIntervalMsP95}`)
  }
  if (!summary.reconnectOk) {
    decision = 'BLOCKED'
    evidence.push('ndi.reconnectOk=false')
  }
  if (decision === 'PASS') {
    evidence.push(`framesAccepted=${summary.framesAccepted} intervalMsP95=${summary.intervalMsP95}`)
  }
  return baseCapability('ndi', decision, entry, evidence)
}

function evaluateAudio(
  report: Epic33VerificationReport,
  thresholds: Epic33Thresholds,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.audio

  if (!summary.routingActive) {
    decision = 'BLOCKED'
    evidence.push('audio.routingActive=false')
  }
  if (summary.deviceLossSilenceRatio < thresholds.audio.minDeviceLossSilenceRatio) {
    decision = 'BLOCKED'
    evidence.push(
      `audio.deviceLossSilenceRatio ${summary.deviceLossSilenceRatio} < ${thresholds.audio.minDeviceLossSilenceRatio}`
    )
  }
  if (!summary.clickIsolatedFromMain) {
    decision = 'BLOCKED'
    evidence.push('audio.clickIsolatedFromMain=false')
  }
  return baseCapability('audio', decision, entry, evidence)
}

function evaluateRecording(
  report: Epic33VerificationReport,
  thresholds: Epic33Thresholds,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.recording

  if (!summary.storageWritable) {
    decision = 'BLOCKED'
    evidence.push('recording.storageWritable=false')
  }
  if (!summary.policyHonored) {
    decision = 'BLOCKED'
    evidence.push('recording.policyHonored=false')
  }
  if (summary.secretsInReport > thresholds.recording.maxSecretsInReport) {
    decision = 'BLOCKED'
    evidence.push(
      `recording.secretsInReport ${summary.secretsInReport} > ${thresholds.recording.maxSecretsInReport}`
    )
  }
  return baseCapability('recording', decision, entry, evidence)
}

function evaluateTimecode(
  report: Epic33VerificationReport,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.timecode

  if (!summary.locked) {
    decision = 'BLOCKED'
    evidence.push('timecode.locked=false')
  }
  if (!summary.mappingConsistentAfterAdvance) {
    decision = 'BLOCKED'
    evidence.push('timecode.mappingConsistentAfterAdvance=false')
  }
  return baseCapability('timecode', decision, entry, evidence)
}

function evaluateConcurrent(
  report: Epic33VerificationReport,
  thresholds: Epic33Thresholds,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.concurrent

  if (summary.subsystemsActive < thresholds.concurrent.minSubsystemsActive) {
    decision = 'BLOCKED'
    evidence.push(
      `concurrent.subsystemsActive ${summary.subsystemsActive} < ${thresholds.concurrent.minSubsystemsActive}`
    )
  }
  if (summary.maxStagePayloadBuildMs > thresholds.concurrent.maxStagePayloadBuildMs) {
    decision = 'BLOCKED'
    evidence.push(
      `concurrent.maxStagePayloadBuildMs ${summary.maxStagePayloadBuildMs} > ${thresholds.concurrent.maxStagePayloadBuildMs}`
    )
  }
  if (!summary.audienceUnblocked) {
    decision = 'BLOCKED'
    evidence.push('concurrent.audienceUnblocked=false')
  }
  if (!summary.withinBudgets) {
    decision = 'BLOCKED'
    evidence.push('concurrent.withinBudgets=false')
  }
  return baseCapability('concurrentSubsystems', decision, entry, evidence)
}

function evaluateFault(
  report: Epic33VerificationReport,
  thresholds: Epic33Thresholds,
  entry: Epic33CapabilityPolicyEntry
): Epic33CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic33GateDecision = 'PASS'
  const summary = report.e2e.fault

  if (summary.faultsInjected < 1) {
    decision = 'BLOCKED'
    evidence.push('fault.faultsInjected < 1')
  }
  if (summary.recoveredRatio < thresholds.fault.minRecoveredRatio) {
    decision = 'BLOCKED'
    evidence.push(
      `fault.recoveredRatio ${summary.recoveredRatio} < ${thresholds.fault.minRecoveredRatio}`
    )
  }
  if (!summary.coreRemainedUsable) {
    decision = 'BLOCKED'
    evidence.push('fault.coreRemainedUsable=false')
  }
  if (!summary.optionalBlockedWithoutCoreBlock) {
    decision = 'BLOCKED'
    evidence.push('fault.optionalBlockedWithoutCoreBlock=false')
  }
  return baseCapability('faultRecovery', decision, entry, evidence)
}

function evaluatePackaged(
  report: Epic33VerificationReport,
  policy: Epic33CapabilityPolicy
): {
  packaged: Record<Epic33PackagedOsId, Epic33PlatformRecord | null>
  procedural: Epic33ProceduralGateResult[]
  exitReasons: string[]
} {
  const packaged: Record<Epic33PackagedOsId, Epic33PlatformRecord | null> = {
    windows: null,
    macos: null,
    linux: null
  }
  const procedural: Epic33ProceduralGateResult[] = []
  const exitReasons: string[] = []

  for (const os of EPIC33_PACKAGED_OS_IDS) {
    const record = report.packaged[os] ?? null
    packaged[os] = record

    const gateId = `packaged.${os}`
    const proceduralEntry = policy.proceduralGates[gateId]
    const rationale = proceduralEntry?.rationale ?? `No procedural gate declared for ${gateId}`
    const operatorRecordable = proceduralEntry?.operatorRecordable !== false

    if (!record) {
      procedural.push({
        id: gateId,
        decision: 'DEFER',
        operatorRecordable,
        rationale,
        evidence: [`No packaged ${os} record present — DEFER (operator must record)`]
      })
      continue
    }

    if (!policy.vrs326.requirePackagedRecordForPromotion) {
      exitReasons.push('Policy must require packagedRecordForPromotion=true')
    }

    if (!record.checklistPass) {
      procedural.push({
        id: gateId,
        decision: 'BLOCKED',
        operatorRecordable,
        rationale,
        evidence: [
          `Packaged ${os} record present but checklistPass=false (${record.notes || 'no notes'})`
        ]
      })
      exitReasons.push(`Packaged ${os} record failed checklist`)
      continue
    }

    procedural.push({
      id: gateId,
      decision: 'PASS',
      operatorRecordable,
      rationale,
      evidence: [
        `Packaged ${os} record: operator=${record.operator} build=${record.buildVersion} runtime=${record.runtime} recordedAt=${record.recordedAt}`
      ]
    })
  }

  return { packaged, procedural, exitReasons }
}

function evaluateSustainedSixHour(
  report: Epic33VerificationReport,
  policy: Epic33CapabilityPolicy
): {
  record: Epic33SixHourRecord | null
  procedural: Epic33ProceduralGateResult
  exitReasons: string[]
} {
  const exitReasons: string[] = []
  const proceduralEntry = policy.proceduralGates.sustainedSixHour
  const rationale =
    proceduralEntry?.rationale ??
    'Sustained six-hour soak is procedural DEFER until operator record'
  const operatorRecordable = proceduralEntry?.operatorRecordable !== false
  const record = report.sustainedSixHour

  if (!record) {
    return {
      record: null,
      procedural: {
        id: 'sustainedSixHour',
        decision: 'DEFER',
        operatorRecordable,
        rationale,
        evidence: ['No sustained six-hour record present — DEFER (operator must record)']
      },
      exitReasons
    }
  }

  if (!policy.vrs326.requireSixHourRecordForPromotion) {
    exitReasons.push('Policy must require sixHourRecordForPromotion=true')
  }

  if (!record.checklistPass) {
    exitReasons.push('Sustained six-hour record failed checklist')
    return {
      record,
      procedural: {
        id: 'sustainedSixHour',
        decision: 'BLOCKED',
        operatorRecordable,
        rationale,
        evidence: [
          `Six-hour record present but checklistPass=false (${record.notes || 'no notes'})`
        ]
      },
      exitReasons
    }
  }

  return {
    record,
    procedural: {
      id: 'sustainedSixHour',
      decision: 'PASS',
      operatorRecordable,
      rationale,
      evidence: [
        `Six-hour record: operator=${record.operator} platform=${record.platform} build=${record.buildVersion}`
      ]
    },
    exitReasons
  }
}

function evaluateOtherProcedural(policy: Epic33CapabilityPolicy): Epic33ProceduralGateResult[] {
  return Object.entries(policy.proceduralGates)
    .filter(([id]) => !id.startsWith('packaged.') && id !== 'sustainedSixHour')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({
      id,
      decision: entry.decision,
      operatorRecordable: entry.operatorRecordable === true,
      rationale: entry.rationale,
      evidence: [entry.rationale]
    }))
}

/**
 * Optional subsystem BLOCKED does not force exitNonZero by itself — fail-closed
 * keeps core usable. Concurrent / fault / core / virtual-clock / privacy still do.
 */
const EXIT_ON_BLOCKED: ReadonlySet<Epic33CapabilityId> = new Set([
  'corePresentation',
  'concurrentSubsystems',
  'faultRecovery'
])

export function evaluateEpic33Gates(input: {
  report: Epic33VerificationReport
  policy: Epic33CapabilityPolicy
  thresholds: Epic33Thresholds
}): Epic33GateEvaluationResult {
  const { report, policy, thresholds } = input
  const exitReasons: string[] = []

  if (policy.vrs326.requireExactPolicyVersion && policy.policyVersion !== 'v1') {
    exitReasons.push(`Unexpected policyVersion ${policy.policyVersion}`)
  }

  if (!policy.vrs326.forbidFabricatedPackagedPass) {
    exitReasons.push('Policy must keep forbidFabricatedPackagedPass=true (VRS-326 honesty)')
  }

  if (policy.failClosed.corePresentationGatedOffByOptionalFailure) {
    exitReasons.push('Policy must keep corePresentationGatedOffByOptionalFailure=false')
  }

  if (
    report.evidenceDesignation === 'packaged-evaluation' &&
    EPIC33_PACKAGED_OS_IDS.every((os) => report.packaged[os] == null)
  ) {
    exitReasons.push(
      'Fabricated packaged PASS refused: evidenceDesignation=packaged-evaluation without operator records'
    )
  }

  const virtual = report.e2e.virtualClock
  if (virtual.advancedUs < thresholds.virtualClock.minAdvancedUs) {
    exitReasons.push(
      `virtualClock.advancedUs ${virtual.advancedUs} < ${thresholds.virtualClock.minAdvancedUs}`
    )
  }
  if (!virtual.mappingConsistent) {
    exitReasons.push('virtualClock.mappingConsistent=false')
  }
  if (!virtual.discontinuityHandled) {
    exitReasons.push('virtualClock.discontinuityHandled=false')
  }

  if (report.e2e.privacy.secretsInReport > 0) {
    exitReasons.push(`Report leaked ${report.e2e.privacy.secretsInReport} secrets — refuse`)
  }
  if (report.e2e.privacy.audioPayloadsInReport > 0) {
    exitReasons.push(
      `Report embedded ${report.e2e.privacy.audioPayloadsInReport} audio payloads — refuse`
    )
  }
  if (report.e2e.privacy.lyricsInReport > 0) {
    exitReasons.push(
      `Report embedded ${report.e2e.privacy.lyricsInReport} lyrics payloads — refuse`
    )
  }

  const capabilities: Epic33CapabilityGateResult[] = [
    evaluateCore(report, policy.capabilities.corePresentation),
    evaluateStage(report, thresholds, policy.capabilities.stage),
    evaluateNdi(report, thresholds, policy.capabilities.ndi),
    evaluateAudio(report, thresholds, policy.capabilities.audio),
    evaluateRecording(report, thresholds, policy.capabilities.recording),
    evaluateTimecode(report, policy.capabilities.timecode),
    evaluateConcurrent(report, thresholds, policy.capabilities.concurrentSubsystems),
    evaluateFault(report, thresholds, policy.capabilities.faultRecovery)
  ]
  capabilities.sort(
    (a, b) => EPIC33_CAPABILITIES.indexOf(a.capability) - EPIC33_CAPABILITIES.indexOf(b.capability)
  )

  const failClosed = evaluateEpic33FailClosed({
    capabilities,
    coreGatedOffByOptionalFailure: policy.failClosed.corePresentationGatedOffByOptionalFailure,
    optionalCapabilities: policy.failClosed.optionalSubsystems
  })

  if (!failClosed.corePresentationUsable) {
    exitReasons.push('Fail-closed violation: core Audience presentation is not usable')
  }

  for (const row of capabilities) {
    if (row.requiredSyntheticRegression && row.decision !== 'PASS') {
      if (EXIT_ON_BLOCKED.has(row.capability)) {
        exitReasons.push(
          `Required synthetic regression failed for ${row.capability}: ${row.decision}`
        )
      }
    }
    if (
      row.claimedShippable &&
      row.policyDecision === 'PASS' &&
      row.decision === 'BLOCKED' &&
      EXIT_ON_BLOCKED.has(row.capability)
    ) {
      exitReasons.push(
        `Claimed-shippable capability ${row.capability} evaluated BLOCKED (policy expected PASS)`
      )
    }
  }

  const packagedResult = evaluatePackaged(report, policy)
  const sixHourResult = evaluateSustainedSixHour(report, policy)
  const otherProcedural = evaluateOtherProcedural(policy)
  const proceduralGates: Epic33ProceduralGateResult[] = [
    ...packagedResult.procedural,
    sixHourResult.procedural,
    ...otherProcedural
  ].sort((a, b) => a.id.localeCompare(b.id))

  exitReasons.push(...packagedResult.exitReasons, ...sixHourResult.exitReasons)

  return {
    schemaVersion: 1,
    policyVersion: policy.policyVersion,
    thresholdsVersion: thresholds.thresholdsVersion,
    evidenceDesignation: policy.evidenceDesignation,
    capabilities,
    proceduralGates,
    failClosed,
    packaged: packagedResult.packaged,
    sustainedSixHour: sixHourResult.record,
    exitNonZero: exitReasons.length > 0,
    exitReasons
  }
}
