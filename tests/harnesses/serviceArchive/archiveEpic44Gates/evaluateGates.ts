/**
 * VRS-274 — Evaluate Epic 44 archive capability gates.
 *
 * Consumes a `Epic44VerificationReport` (retrieval harness output + e2e soak
 * results + operator platform records) plus a versioned policy + thresholds,
 * and returns per-capability PASS | BLOCKED | DEFER. Never fabricates packaged
 * PASS: packaged OS remains DEFER unless a matching `Epic44PlatformRecord` is
 * present and reports checklistPass=true. Never fabricates sqlite-vec / ANN
 * PASS: those inherit the VRS-268 retrieval gate.
 */

import { EPIC44_PACKAGED_OS_IDS } from './types'
import type {
  Epic44CapabilityGateResult,
  Epic44CapabilityId,
  Epic44CapabilityPolicy,
  Epic44CapabilityPolicyEntry,
  Epic44GateDecision,
  Epic44GateEvaluationResult,
  Epic44PackagedOsId,
  Epic44PlatformRecord,
  Epic44ProceduralGateResult,
  Epic44Thresholds,
  Epic44VerificationReport
} from './types'
import { EPIC44_ARCHIVE_CAPABILITIES } from './types'
import { evaluateEpic44FailClosed } from './failClosed'

function baseCapability(
  capability: Epic44CapabilityId,
  decision: Epic44GateDecision,
  policyEntry: Epic44CapabilityPolicyEntry,
  evidence: string[]
): Epic44CapabilityGateResult {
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

function evaluateIngest(
  report: Epic44VerificationReport,
  thresholds: Epic44Thresholds,
  entry: Epic44CapabilityPolicyEntry
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  const summary = report.e2e.ingest
  let decision: Epic44GateDecision = 'PASS'

  if (summary.ingestedRuns === 0) {
    decision = 'BLOCKED'
    evidence.push('No ingest runs observed in e2e soak')
  } else {
    evidence.push(
      `ingestedRuns=${summary.ingestedRuns} activatedGenerations=${summary.activatedGenerations}`
    )
    if (summary.correctAfterActivateRatio < thresholds.ingest.minCorrectAfterActivate) {
      decision = 'BLOCKED'
      evidence.push(
        `correctAfterActivateRatio ${summary.correctAfterActivateRatio} < ${thresholds.ingest.minCorrectAfterActivate}`
      )
    }
    if (summary.idempotentRatio < thresholds.ingest.minIdempotentRatio) {
      decision = 'BLOCKED'
      evidence.push(
        `idempotentRatio ${summary.idempotentRatio} < ${thresholds.ingest.minIdempotentRatio}`
      )
    }
  }

  return baseCapability('ingest', decision, entry, evidence)
}

interface RetrievalEvaluationOutcome {
  result: Epic44CapabilityGateResult
  extraExitReasons: string[]
}

function evaluateRetrieval(
  report: Epic44VerificationReport,
  entry: Epic44CapabilityPolicyEntry
): RetrievalEvaluationOutcome {
  const evidence: string[] = []
  const extraExitReasons: string[] = []
  let decision: Epic44GateDecision = 'PASS'

  if (!report.retrieval || !report.retrievalEvaluation) {
    decision = 'BLOCKED'
    evidence.push('No VRS-268 retrieval report / evaluation attached to Epic 44 report')
    return {
      result: baseCapability('retrieval', decision, entry, evidence),
      extraExitReasons
    }
  }

  if (report.retrievalEvaluation.exitNonZero) {
    decision = 'BLOCKED'
    evidence.push(
      `retrievalEvaluation.exitNonZero=true (${report.retrievalEvaluation.exitReasons.length} reasons)`
    )
    for (const reason of report.retrievalEvaluation.exitReasons) {
      evidence.push(`retrieval: ${reason}`)
      extraExitReasons.push(`retrieval: ${reason}`)
    }
  }

  const fabricated = report.retrieval.rows.filter(
    (row) =>
      (row.profileId === 'sqlite_vector' || row.profileId === 'sidecar_ann') &&
      (row.status === 'ok' || row.status === 'PASS')
  )
  if (fabricated.length > 0) {
    decision = 'BLOCKED'
    for (const row of fabricated) {
      const detail = `Retrieval report fabricated ${row.profileId} PASS — refuse`
      evidence.push(detail)
      extraExitReasons.push(detail)
    }
  }

  if (!report.retrievalEvaluation.persistenceOk) {
    decision = 'BLOCKED'
    evidence.push('retrievalEvaluation.persistenceOk=false')
    extraExitReasons.push('retrieval: persistenceOk=false')
  }
  if (!report.retrievalEvaluation.allocationOk) {
    decision = 'BLOCKED'
    evidence.push('retrievalEvaluation.allocationOk=false')
    extraExitReasons.push('retrieval: allocationOk=false')
  }

  if (decision === 'PASS') {
    evidence.push(
      `retrieval PASS on ${report.retrievalEvaluation.capabilities
        .map((row) => `${row.capability}=${row.decision}`)
        .join(',')}`
    )
  }
  return {
    result: baseCapability('retrieval', decision, entry, evidence),
    extraExitReasons
  }
}

function evaluateSearch(
  report: Epic44VerificationReport,
  thresholds: Epic44Thresholds,
  entry: Epic44CapabilityPolicyEntry
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic44GateDecision = 'PASS'
  const summary = report.e2e.search

  if (summary.queriesRun === 0) {
    decision = 'BLOCKED'
    evidence.push('No e2e search queries executed')
  } else {
    if (summary.recallAt1 < thresholds.search.minRecallAt1) {
      decision = 'BLOCKED'
      evidence.push(`search.recallAt1 ${summary.recallAt1} < ${thresholds.search.minRecallAt1}`)
    }
    if (summary.filterCorrectness < thresholds.search.minFilterCorrectness) {
      decision = 'BLOCKED'
      evidence.push(
        `search.filterCorrectness ${summary.filterCorrectness} < ${thresholds.search.minFilterCorrectness}`
      )
    }
    if (summary.evidenceResolvedRatio < thresholds.search.minEvidenceResolvedRatio) {
      decision = 'BLOCKED'
      evidence.push(
        `search.evidenceResolvedRatio ${summary.evidenceResolvedRatio} < ${thresholds.search.minEvidenceResolvedRatio}`
      )
    }
    if (!summary.lexicalFallbackAvailable) {
      decision = 'BLOCKED'
      evidence.push('search.lexicalFallbackAvailable=false')
    }
  }
  return baseCapability('search', decision, entry, evidence)
}

function evaluateWorkspace(
  report: Epic44VerificationReport,
  thresholds: Epic44Thresholds,
  entry: Epic44CapabilityPolicyEntry
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic44GateDecision = 'PASS'
  const summary = report.e2e.workspace

  if (summary.rebuildAfterPurgeReintroducesText) {
    decision = 'BLOCKED'
    evidence.push('workspace.rebuildAfterPurgeReintroducesText=true (privacy violation)')
  }
  if (summary.rebuildAfterPurgeCleanRatio < thresholds.workspace.minRebuildAfterPurgeCleanRatio) {
    decision = 'BLOCKED'
    evidence.push(
      `workspace.rebuildAfterPurgeCleanRatio ${summary.rebuildAfterPurgeCleanRatio} < ${thresholds.workspace.minRebuildAfterPurgeCleanRatio}`
    )
  }
  return baseCapability('workspace', decision, entry, evidence)
}

function evaluateCollections(
  report: Epic44VerificationReport,
  thresholds: Epic44Thresholds,
  entry: Epic44CapabilityPolicyEntry
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic44GateDecision = 'PASS'
  const summary = report.e2e.collections

  if (summary.exportsChecked === 0) {
    decision = 'BLOCKED'
    evidence.push('No exports evaluated in soak')
  }
  if (summary.privateTextLeaks > thresholds.collections.maxPrivateTextLeaks) {
    decision = 'BLOCKED'
    evidence.push(
      `collections.privateTextLeaks ${summary.privateTextLeaks} > ${thresholds.collections.maxPrivateTextLeaks}`
    )
  }
  if (!summary.referenceOnlyExportsRedact) {
    decision = 'BLOCKED'
    evidence.push('collections.referenceOnlyExportsRedact=false (reference-only leaked text)')
  }
  return baseCapability('collections', decision, entry, evidence)
}

function evaluateMaintenance(
  report: Epic44VerificationReport,
  thresholds: Epic44Thresholds,
  entry: Epic44CapabilityPolicyEntry
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic44GateDecision = 'PASS'
  const summary = report.e2e.maintenance

  if (summary.upgradeAtomicRatio < thresholds.maintenance.minUpgradeAtomicRatio) {
    decision = 'BLOCKED'
    evidence.push(
      `maintenance.upgradeAtomicRatio ${summary.upgradeAtomicRatio} < ${thresholds.maintenance.minUpgradeAtomicRatio}`
    )
  }
  if (summary.lowDiskFailClosedRatio < thresholds.maintenance.minLowDiskFailClosedRatio) {
    decision = 'BLOCKED'
    evidence.push(
      `maintenance.lowDiskFailClosedRatio ${summary.lowDiskFailClosedRatio} < ${thresholds.maintenance.minLowDiskFailClosedRatio}`
    )
  }
  if (summary.backupGuardRefuseRatio < thresholds.maintenance.minBackupGuardRefuseRatio) {
    decision = 'BLOCKED'
    evidence.push(
      `maintenance.backupGuardRefuseRatio ${summary.backupGuardRefuseRatio} < ${thresholds.maintenance.minBackupGuardRefuseRatio}`
    )
  }
  if (!summary.priorGenerationRemainedActiveOnFailure) {
    decision = 'BLOCKED'
    evidence.push('maintenance.priorGenerationRemainedActiveOnFailure=false')
  }
  return baseCapability('maintenance', decision, entry, evidence)
}

function evaluateLiveConcurrency(
  report: Epic44VerificationReport,
  thresholds: Epic44Thresholds,
  entry: Epic44CapabilityPolicyEntry
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  let decision: Epic44GateDecision = 'PASS'
  const summary = report.e2e.liveConcurrency

  if (!summary.ingestPausedUnderAsrBusy) {
    decision = 'BLOCKED'
    evidence.push('liveConcurrency.ingestPausedUnderAsrBusy=false (did not yield)')
  }
  if (!summary.searchCompletedWithinBudget) {
    decision = 'BLOCKED'
    evidence.push('liveConcurrency.searchCompletedWithinBudget=false')
  }
  if (
    summary.searchLatencyMsWhileAsrBusy > thresholds.liveConcurrency.maxSearchLatencyMsWhileAsrBusy
  ) {
    decision = 'BLOCKED'
    evidence.push(
      `liveConcurrency.searchLatencyMsWhileAsrBusy ${summary.searchLatencyMsWhileAsrBusy} > ${thresholds.liveConcurrency.maxSearchLatencyMsWhileAsrBusy}`
    )
  }
  return baseCapability('liveConcurrency', decision, entry, evidence)
}

function evaluateReview(
  policy: Epic44CapabilityPolicy,
  entry: Epic44CapabilityPolicyEntry,
  capabilityRows: Epic44CapabilityGateResult[]
): Epic44CapabilityGateResult {
  const evidence: string[] = []
  const failClosed = evaluateEpic44FailClosed({
    capabilities: [
      ...capabilityRows.filter((row) => row.capability !== 'review'),
      { capability: 'review', decision: 'PASS' }
    ],
    reviewGatedOffByCapabilityFailure: policy.failClosed.reviewGatedOffByCapabilityFailure,
    policyAllowsLexicalFallback: policy.failClosed.lexicalOrStructuredFallbackWhenSemanticBlocked
  })

  evidence.push(...failClosed.evidence)

  if (!failClosed.reviewUsable) {
    return baseCapability('review', 'BLOCKED', entry, evidence)
  }

  if (policy.failClosed.reviewGatedOffByCapabilityFailure) {
    evidence.push('Policy incorrectly gates review off on capability failure')
    return baseCapability('review', 'BLOCKED', entry, evidence)
  }

  evidence.push('Canonical Service Review remains usable (fail-closed)')
  return baseCapability('review', 'PASS', entry, evidence)
}

function evaluatePackaged(
  report: Epic44VerificationReport,
  policy: Epic44CapabilityPolicy
): {
  packaged: Record<Epic44PackagedOsId, Epic44PlatformRecord | null>
  procedural: Epic44ProceduralGateResult[]
  exitReasons: string[]
} {
  const packaged: Record<Epic44PackagedOsId, Epic44PlatformRecord | null> = {
    windows: null,
    macos: null,
    linux: null
  }
  const procedural: Epic44ProceduralGateResult[] = []
  const exitReasons: string[] = []

  for (const os of EPIC44_PACKAGED_OS_IDS) {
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

    if (!policy.vrs274.requirePackagedRecordForPromotion) {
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

function evaluateOtherProcedural(policy: Epic44CapabilityPolicy): Epic44ProceduralGateResult[] {
  return Object.entries(policy.proceduralGates)
    .filter(([id]) => !id.startsWith('packaged.'))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, entry]) => ({
      id,
      decision: entry.decision,
      operatorRecordable: entry.operatorRecordable === true,
      rationale: entry.rationale,
      evidence: [entry.rationale]
    }))
}

export function evaluateArchiveEpic44Gates(input: {
  report: Epic44VerificationReport
  policy: Epic44CapabilityPolicy
  thresholds: Epic44Thresholds
}): Epic44GateEvaluationResult {
  const { report, policy, thresholds } = input
  const exitReasons: string[] = []

  if (policy.vrs274.requireExactPolicyVersion && policy.policyVersion !== 'v1') {
    exitReasons.push(`Unexpected policyVersion ${policy.policyVersion}`)
  }

  if (!policy.vrs274.forbidFabricatedPackagedPass) {
    exitReasons.push('Policy must keep forbidFabricatedPackagedPass=true (VRS-227 honesty)')
  }

  if (!policy.failClosed.lexicalOrStructuredFallbackWhenSemanticBlocked) {
    exitReasons.push('Policy must set lexicalOrStructuredFallbackWhenSemanticBlocked=true')
  }
  if (policy.failClosed.reviewGatedOffByCapabilityFailure) {
    exitReasons.push('Policy must keep reviewGatedOffByCapabilityFailure=false')
  }

  const ingest = evaluateIngest(report, thresholds, policy.capabilities.ingest)
  const retrievalOutcome = evaluateRetrieval(report, policy.capabilities.retrieval)
  const retrieval = retrievalOutcome.result
  exitReasons.push(...retrievalOutcome.extraExitReasons)
  const search = evaluateSearch(report, thresholds, policy.capabilities.search)
  const workspace = evaluateWorkspace(report, thresholds, policy.capabilities.workspace)
  const collections = evaluateCollections(report, thresholds, policy.capabilities.collections)
  const maintenance = evaluateMaintenance(report, thresholds, policy.capabilities.maintenance)
  const liveConcurrency = evaluateLiveConcurrency(
    report,
    thresholds,
    policy.capabilities.liveConcurrency
  )

  const partial = [ingest, retrieval, search, workspace, collections, maintenance, liveConcurrency]
  const review = evaluateReview(policy, policy.capabilities.review, partial)

  const capabilities: Epic44CapabilityGateResult[] = [...partial, review]
  capabilities.sort(
    (a, b) =>
      EPIC44_ARCHIVE_CAPABILITIES.indexOf(a.capability) -
      EPIC44_ARCHIVE_CAPABILITIES.indexOf(b.capability)
  )

  const failClosed = evaluateEpic44FailClosed({
    capabilities,
    reviewGatedOffByCapabilityFailure: policy.failClosed.reviewGatedOffByCapabilityFailure,
    policyAllowsLexicalFallback: policy.failClosed.lexicalOrStructuredFallbackWhenSemanticBlocked
  })

  if (!failClosed.reviewUsable) {
    exitReasons.push('Fail-closed violation: canonical Service Review is not usable')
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
  }

  // Snippet policy: privacy soak must not leak private text into the report itself.
  if (report.e2e.privacy.snippetsInReport > 0) {
    exitReasons.push(
      `Report leaked ${report.e2e.privacy.snippetsInReport} private snippets — refuse`
    )
  }
  if (report.e2e.privacy.privateTextRemainsAfterCascade) {
    exitReasons.push('Privacy soak: private text remains after cascade delete')
  }

  const packagedResult = evaluatePackaged(report, policy)
  const otherProcedural = evaluateOtherProcedural(policy)
  const proceduralGates: Epic44ProceduralGateResult[] = [
    ...packagedResult.procedural,
    ...otherProcedural
  ].sort((a, b) => a.id.localeCompare(b.id))

  exitReasons.push(...packagedResult.exitReasons)

  return {
    schemaVersion: 1,
    policyVersion: policy.policyVersion,
    thresholdsVersion: thresholds.thresholdsVersion,
    evidenceDesignation: policy.evidenceDesignation,
    capabilities,
    proceduralGates,
    failClosed,
    packaged: packagedResult.packaged,
    exitNonZero: exitReasons.length > 0,
    exitReasons
  }
}
