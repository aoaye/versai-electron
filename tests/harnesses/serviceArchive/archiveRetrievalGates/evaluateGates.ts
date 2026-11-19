/**
 * Evaluate archive retrieval capability gates (VRS-268).
 *
 * Synthetic evidence never fabricates packaged OS or large-archive PASS.
 * sqlite_vector / sidecar_ann must remain UNAVAILABLE / BLOCKED / DEFER
 * until packaging-safe evidence exists.
 */

import type { ArchiveRetrievalProfileId } from '../../../../src/shared/serviceArchive/archiveRetrievalProfile'
import { ARCHIVE_RETRIEVAL_PROFILE_IDS } from '../../../../src/shared/serviceArchive/archiveRetrievalProfile'
import type {
  ArchiveRetrievalAdapterReportRow,
  ArchiveRetrievalCapabilityGateResult,
  ArchiveRetrievalCapabilityPolicy,
  ArchiveRetrievalCapabilityPolicyEntry,
  ArchiveRetrievalGateDecision,
  ArchiveRetrievalGateEvaluationResult,
  ArchiveRetrievalGateReportLike,
  ArchiveRetrievalProceduralGateResult,
  ArchiveRetrievalProfileThresholds,
  ArchiveRetrievalThresholds
} from './types'

function metricMissing(value: number | null | undefined): boolean {
  return value === null || value === undefined || Number.isNaN(value)
}

function below(value: number | null | undefined, min: number): boolean {
  return metricMissing(value) || (value as number) < min
}

function above(value: number | null | undefined, max: number): boolean {
  return metricMissing(value) || (value as number) > max
}

function baseResult(
  capability: ArchiveRetrievalProfileId,
  decision: ArchiveRetrievalGateDecision,
  policyEntry: ArchiveRetrievalCapabilityPolicyEntry,
  evidence: string[]
): ArchiveRetrievalCapabilityGateResult {
  return {
    capability,
    decision,
    policyDecision: policyEntry.decision,
    evidence
  }
}

function rowsFor(
  report: ArchiveRetrievalGateReportLike,
  profileId: ArchiveRetrievalProfileId
): ArchiveRetrievalAdapterReportRow[] {
  return report.rows.filter((row) => row.profileId === profileId)
}

function evaluateMeasuredProfile(
  profileId: 'fts_lexical' | 'exact_bounded_matrix',
  report: ArchiveRetrievalGateReportLike,
  thresholds: ArchiveRetrievalProfileThresholds,
  policyEntry: ArchiveRetrievalCapabilityPolicyEntry
): ArchiveRetrievalCapabilityGateResult {
  const evidence: string[] = []
  const rows = rowsFor(report, profileId).filter(
    (row) => row.corpusSize === 'small' || row.corpusSize === 'medium'
  )

  if (rows.length === 0) {
    return baseResult(profileId, 'BLOCKED', policyEntry, [
      `No small/medium adapter rows for ${profileId}`
    ])
  }

  let decision: ArchiveRetrievalGateDecision = 'PASS'

  for (const row of rows) {
    if (row.status !== 'ok' && row.status !== 'PASS') {
      decision = 'BLOCKED'
      evidence.push(`${profileId}/${row.corpusSize} status=${row.status}`)
      continue
    }
    if (below(row.recallAt1, thresholds.minRecallAt1)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} recallAt1 ${row.recallAt1} < ${thresholds.minRecallAt1}`
      )
    }
    if (below(row.mrr, thresholds.minMrr)) {
      decision = 'BLOCKED'
      evidence.push(`${profileId}/${row.corpusSize} mrr ${row.mrr} < ${thresholds.minMrr}`)
    }
    if (above(row.queryLatencyMsP95, thresholds.maxQueryLatencyMsP95)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} queryLatencyMsP95 ${row.queryLatencyMsP95} > ${thresholds.maxQueryLatencyMsP95}`
      )
    }
    if (above(row.indexBuildMs, thresholds.maxIndexBuildMs)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} indexBuildMs ${row.indexBuildMs} > ${thresholds.maxIndexBuildMs}`
      )
    }
    if (above(row.rssBytes, thresholds.maxRssBytes)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} rssBytes ${row.rssBytes} > ${thresholds.maxRssBytes}`
      )
    }
    if (above(row.diskBytes, thresholds.maxDiskBytes)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} diskBytes ${row.diskBytes} > ${thresholds.maxDiskBytes}`
      )
    }
    if (above(row.updateMs, thresholds.maxUpdateMs)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} updateMs ${row.updateMs} > ${thresholds.maxUpdateMs}`
      )
    }
    if (above(row.deleteMs, thresholds.maxDeleteMs)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} deleteMs ${row.deleteMs} > ${thresholds.maxDeleteMs}`
      )
    }
    if (above(row.rebuildMs, thresholds.maxRebuildMs)) {
      decision = 'BLOCKED'
      evidence.push(
        `${profileId}/${row.corpusSize} rebuildMs ${row.rebuildMs} > ${thresholds.maxRebuildMs}`
      )
    }
  }

  if (decision === 'PASS') {
    evidence.push(
      `${profileId} meets synthetic floors on ${rows.map((r) => r.corpusSize).join(',')}`
    )
  }

  return baseResult(profileId, decision, policyEntry, evidence)
}

function evaluateSqliteVector(
  report: ArchiveRetrievalGateReportLike,
  thresholds: ArchiveRetrievalThresholds,
  policyEntry: ArchiveRetrievalCapabilityPolicyEntry
): ArchiveRetrievalCapabilityGateResult {
  const evidence: string[] = []
  const rows = rowsFor(report, 'sqlite_vector')
  const expect = thresholds.stubs.sqlite_vector.expectStatus
  let decision: ArchiveRetrievalGateDecision = expect

  if (rows.length === 0) {
    decision = 'BLOCKED'
    evidence.push('sqlite_vector adapter did not report status')
  } else {
    for (const row of rows) {
      const status = row.status === 'ok' ? 'PASS' : row.status
      if (status === 'PASS') {
        decision = 'BLOCKED'
        evidence.push(
          'sqlite_vector must not PASS without packaging-safe native evidence (no sqlite-vec in app)'
        )
      } else if (status !== 'UNAVAILABLE' && status !== 'BLOCKED') {
        decision = 'BLOCKED'
        evidence.push(`sqlite_vector unexpected status=${status}`)
      } else {
        evidence.push(
          `sqlite_vector/${row.corpusSize} status=${status}${row.unavailableReason ? `: ${row.unavailableReason}` : ''}`
        )
      }
    }
  }

  if (
    policyEntry.decision === 'BLOCKED' &&
    (decision === 'UNAVAILABLE' || decision === 'BLOCKED')
  ) {
    decision = 'BLOCKED'
  }

  return baseResult('sqlite_vector', decision, policyEntry, evidence)
}

function evaluateSidecarAnn(
  report: ArchiveRetrievalGateReportLike,
  thresholds: ArchiveRetrievalThresholds,
  policyEntry: ArchiveRetrievalCapabilityPolicyEntry
): ArchiveRetrievalCapabilityGateResult {
  const evidence: string[] = []
  const rows = rowsFor(report, 'sidecar_ann')
  const expect = thresholds.stubs.sidecar_ann.expectStatus
  let decision: ArchiveRetrievalGateDecision = expect

  if (rows.length === 0) {
    decision = 'BLOCKED'
    evidence.push('sidecar_ann adapter did not report status')
  } else {
    for (const row of rows) {
      const status = row.status === 'ok' ? 'PASS' : row.status
      if (status === 'PASS') {
        decision = 'BLOCKED'
        evidence.push('sidecar_ann must not PASS without large-archive packaging soak evidence')
      } else if (status !== 'UNAVAILABLE' && status !== 'BLOCKED' && status !== 'DEFER') {
        decision = 'BLOCKED'
        evidence.push(`sidecar_ann unexpected status=${status}`)
      } else {
        evidence.push(
          `sidecar_ann/${row.corpusSize} status=${status}${row.unavailableReason ? `: ${row.unavailableReason}` : ''}`
        )
        decision = status
      }
    }
  }

  if (policyEntry.decision === 'DEFER') {
    decision = 'DEFER'
  }

  return baseResult('sidecar_ann', decision, policyEntry, evidence)
}

function evaluateProcedural(
  policy: ArchiveRetrievalCapabilityPolicy
): ArchiveRetrievalProceduralGateResult[] {
  return Object.entries(policy.proceduralGates).map(([id, entry]) => ({
    id,
    decision: entry.decision,
    evidence: [entry.rationale]
  }))
}

function evaluatePersistence(
  report: ArchiveRetrievalGateReportLike,
  policy: ArchiveRetrievalCapabilityPolicy
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!report.persistence.vectorsRebuildableFromTextAndModelHashes) {
    reasons.push('Report must assert vectorsRebuildableFromTextAndModelHashes')
  }
  if (!report.persistence.acceleratorDisposable) {
    reasons.push('Report must assert acceleratorDisposable')
  }
  if (!report.persistence.forbidOpaqueIdOnlyVectorStore) {
    reasons.push('Report must assert forbidOpaqueIdOnlyVectorStore')
  }
  if (!policy.persistence.vectorsRebuildableFromTextAndModelHashes) {
    reasons.push('Policy persistence contract broken')
  }
  return { ok: reasons.length === 0, reasons }
}

function evaluateAllocation(
  report: ArchiveRetrievalGateReportLike,
  policy: ArchiveRetrievalCapabilityPolicy,
  thresholds: ArchiveRetrievalThresholds
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!report.allocation.forbidUnboundedWholeArchiveOnRendererOrLive) {
    reasons.push('Report must assert forbidUnboundedWholeArchiveOnRendererOrLive')
  }
  if (report.allocation.attemptedUnboundedRendererOrLiveLoad) {
    reasons.push('Harness attempted unbounded whole-archive load on renderer/Live — forbidden')
  }
  if (report.allocation.exactMatrixMaxRowsObserved > thresholds.allocation.maxExactMatrixRows) {
    reasons.push(
      `exactMatrixMaxRowsObserved ${report.allocation.exactMatrixMaxRowsObserved} > ${thresholds.allocation.maxExactMatrixRows}`
    )
  }
  if (!policy.allocation.forbidUnboundedWholeArchiveOnRendererOrLive) {
    reasons.push('Policy allocation contract broken')
  }
  return { ok: reasons.length === 0, reasons }
}

export function evaluateArchiveRetrievalGates(options: {
  report: ArchiveRetrievalGateReportLike
  policy: ArchiveRetrievalCapabilityPolicy
  thresholds: ArchiveRetrievalThresholds
}): ArchiveRetrievalGateEvaluationResult {
  const { report, policy, thresholds } = options
  const exitReasons: string[] = []

  const capabilities: ArchiveRetrievalCapabilityGateResult[] = []

  for (const profileId of ARCHIVE_RETRIEVAL_PROFILE_IDS) {
    const policyEntry = policy.capabilities[profileId]
    if (profileId === 'fts_lexical') {
      capabilities.push(
        evaluateMeasuredProfile('fts_lexical', report, thresholds.profiles.fts_lexical, policyEntry)
      )
    } else if (profileId === 'exact_bounded_matrix') {
      capabilities.push(
        evaluateMeasuredProfile(
          'exact_bounded_matrix',
          report,
          thresholds.profiles.exact_bounded_matrix,
          policyEntry
        )
      )
    } else if (profileId === 'sqlite_vector') {
      capabilities.push(evaluateSqliteVector(report, thresholds, policyEntry))
    } else {
      capabilities.push(evaluateSidecarAnn(report, thresholds, policyEntry))
    }
  }

  const proceduralGates = evaluateProcedural(policy)
  const persistence = evaluatePersistence(report, policy)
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
    // Fabricated PASS on stubs is a hard failure (adapter status or gate decision)
    if (row.capability === 'sqlite_vector' || row.capability === 'sidecar_ann') {
      const fabricated = report.rows.some(
        (r) => r.profileId === row.capability && (r.status === 'ok' || r.status === 'PASS')
      )
      if (fabricated || row.decision === 'PASS') {
        exitReasons.push(`${row.capability} must not PASS without packaging evidence`)
      }
    }
  }

  if (!persistence.ok) {
    exitReasons.push(...persistence.reasons)
  }
  if (!allocation.ok) {
    exitReasons.push(...allocation.reasons)
  }

  return {
    schemaVersion: 1,
    policyVersion: policy.policyVersion,
    thresholdsVersion: thresholds.thresholdsVersion,
    capabilities,
    proceduralGates,
    persistenceOk: persistence.ok,
    allocationOk: allocation.ok,
    exitNonZero: exitReasons.length > 0,
    exitReasons
  }
}
