/**
 * VRS-274 — Epic 44 archive capability gate evaluator tests.
 *
 * Verifies:
 *   • Composed report PASSes all archive capabilities when both retrieval + e2e
 *     evidence meet floors and packaged records are absent (procedural DEFER).
 *   • Packaged Windows / macOS / Linux promotes DEFER → PASS only when an
 *     operator record is present with every checklist item true.
 *   • sqlite_vector / sidecar_ann fabricated PASS in the retrieval report is
 *     refused (inherit VRS-268 honesty).
 *   • Fail-closed: canonical Service Review remains usable when search /
 *     retrieval BLOCKED; lexical/structured fallback stays available.
 *   • Capability record mirrors the policy file exactly.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  EPIC44_ARCHIVE_CAPABILITIES,
  EPIC44_ARCHIVE_CAPABILITY_RECORD,
  EPIC44_PACKAGED_OS_IDS,
  evaluateArchiveEpic44Gates,
  type Epic44CapabilityPolicy,
  type Epic44PackagedOsId,
  type Epic44PlatformRecord,
  type Epic44Thresholds,
  type Epic44VerificationReport
} from '../../../tests/harnesses/serviceArchive/archiveEpic44Gates'
import type {
  ArchiveRetrievalCapabilityPolicy,
  ArchiveRetrievalGateEvaluationResult,
  ArchiveRetrievalGateReportLike,
  ArchiveRetrievalThresholds
} from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates'
import { evaluateArchiveRetrievalGates } from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates/evaluateGates'
import { platformRecordFromShape } from '../../../scripts/archive-retrieval-benchmark/src/epic44/aggregator'

const epic44PolicyPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/epic44-policy.v1.json'
)
const epic44ThresholdsPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/epic44-thresholds.v1.json'
)
const retrievalPolicyPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/capability-policy.v1.json'
)
const retrievalThresholdsPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/thresholds.v1.json'
)

function loadEpic44Policy(): Epic44CapabilityPolicy {
  return JSON.parse(readFileSync(epic44PolicyPath, 'utf8')) as Epic44CapabilityPolicy
}
function loadEpic44Thresholds(): Epic44Thresholds {
  return JSON.parse(readFileSync(epic44ThresholdsPath, 'utf8')) as Epic44Thresholds
}
function loadRetrievalPolicy(): ArchiveRetrievalCapabilityPolicy {
  return JSON.parse(readFileSync(retrievalPolicyPath, 'utf8')) as ArchiveRetrievalCapabilityPolicy
}
function loadRetrievalThresholds(): ArchiveRetrievalThresholds {
  return JSON.parse(readFileSync(retrievalThresholdsPath, 'utf8')) as ArchiveRetrievalThresholds
}

function measuredRow(
  profileId: 'fts_lexical' | 'exact_bounded_matrix',
  size: 'small' | 'medium'
): ArchiveRetrievalGateReportLike['rows'][number] {
  return {
    profileId,
    status: 'ok',
    corpusSize: size,
    recallAt1: 0.9,
    mrr: 0.85,
    queryLatencyMsP95: 5,
    indexBuildMs: 25,
    rssBytes: 4_000_000,
    diskBytes: 100_000,
    updateMs: 5,
    deleteMs: 5,
    rebuildMs: 25,
    rowCount: size === 'small' ? 48 : 400
  }
}

function stubRow(
  profileId: 'sqlite_vector' | 'sidecar_ann',
  reason: string
): ArchiveRetrievalGateReportLike['rows'][number] {
  return {
    profileId,
    status: 'UNAVAILABLE',
    corpusSize: 'small',
    recallAt1: null,
    mrr: null,
    queryLatencyMsP95: null,
    indexBuildMs: null,
    rssBytes: null,
    diskBytes: null,
    updateMs: null,
    deleteMs: null,
    rebuildMs: null,
    rowCount: null,
    unavailableReason: reason
  }
}

function baseRetrievalReport(): ArchiveRetrievalGateReportLike {
  return {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: 'fixtures/synthetic-corpus.v1.json',
      platform: 'linux',
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'int8'
    },
    persistence: {
      vectorsRebuildableFromTextAndModelHashes: true,
      acceleratorDisposable: true,
      forbidOpaqueIdOnlyVectorStore: true
    },
    allocation: {
      forbidUnboundedWholeArchiveOnRendererOrLive: true,
      exactMatrixMaxRowsObserved: 400,
      attemptedUnboundedRendererOrLiveLoad: false
    },
    rows: [
      measuredRow('fts_lexical', 'small'),
      measuredRow('fts_lexical', 'medium'),
      measuredRow('exact_bounded_matrix', 'small'),
      measuredRow('exact_bounded_matrix', 'medium'),
      stubRow('sqlite_vector', 'no sqlite-vec'),
      stubRow('sidecar_ann', 'no ANN')
    ]
  }
}

function evaluateRetrieval(
  report: ArchiveRetrievalGateReportLike = baseRetrievalReport()
): ArchiveRetrievalGateEvaluationResult {
  return evaluateArchiveRetrievalGates({
    report,
    policy: loadRetrievalPolicy(),
    thresholds: loadRetrievalThresholds()
  })
}

function goodE2E(): Epic44VerificationReport['e2e'] {
  return {
    ingest: {
      ingestedRuns: 2,
      activatedGenerations: 3,
      correctAfterActivateRatio: 1,
      idempotentRatio: 1
    },
    search: {
      queriesRun: 4,
      recallAt1: 1,
      filterCorrectness: 1,
      evidenceResolvedRatio: 1,
      lexicalFallbackAvailable: true
    },
    workspace: {
      rebuildAfterPurgeReintroducesText: false,
      rebuildAfterPurgeCleanRatio: 1
    },
    collections: {
      exportsChecked: 2,
      privateTextLeaks: 0,
      referenceOnlyExportsRedact: true
    },
    maintenance: {
      upgradeAtomicRatio: 1,
      lowDiskFailClosedRatio: 1,
      backupGuardRefuseRatio: 1,
      priorGenerationRemainedActiveOnFailure: true
    },
    liveConcurrency: {
      searchLatencyMsWhileAsrBusy: 250,
      ingestPausedUnderAsrBusy: true,
      searchCompletedWithinBudget: true
    },
    privacy: {
      privateTextRemainsAfterCascade: false,
      graphInputsPresent: false,
      chunksRemainingForDeletedRun: 0,
      ftsRemainingForDeletedRun: 0,
      vectorRemainingForDeletedRun: 0,
      snippetsInReport: 0,
      collectionsReferencingDeletedRun: 0,
      savedQueriesReferencingDeletedRun: 0,
      exportsReferencingDeletedRun: 0
    }
  }
}

function baseReport(overrides: Partial<Epic44VerificationReport> = {}): Epic44VerificationReport {
  const retrieval = overrides.retrieval ?? baseRetrievalReport()
  const retrievalEvaluation =
    overrides.retrievalEvaluation ?? evaluateRetrieval(retrieval ?? undefined)
  return {
    version: 1,
    sourceTicket: 'VRS-274',
    evidenceDesignation: 'synthetic-regression-only',
    generatedAt: '2026-09-04T00:00:00.000Z',
    configuration: {
      platform: 'linux',
      fixturePath: 'fixtures/synthetic-corpus.v1.json',
      epicId: 'epic-44'
    },
    retrieval,
    retrievalEvaluation,
    e2e: goodE2E(),
    packaged: { windows: null, macos: null, linux: null },
    ...overrides
  }
}

describe('evaluateArchiveEpic44Gates (VRS-274)', () => {
  it('PASSes every archive capability on clean synthetic evidence, DEFERs packaged OS', () => {
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport(),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })

    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    for (const capability of EPIC44_ARCHIVE_CAPABILITIES) {
      expect(byId[capability]).toBe('PASS')
    }

    const packaged = Object.fromEntries(
      evaluation.proceduralGates
        .filter((row) => row.id.startsWith('packaged.'))
        .map((row) => [row.id, row.decision])
    )
    expect(packaged['packaged.windows']).toBe('DEFER')
    expect(packaged['packaged.macos']).toBe('DEFER')
    expect(packaged['packaged.linux']).toBe('DEFER')

    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.failClosed.reviewUsable).toBe(true)
  })

  it('promotes packaged OS DEFER→PASS only when operator record has all checklist items true', () => {
    const linuxRecord: Epic44PlatformRecord = {
      os: 'linux',
      recordedAt: '2026-09-04T12:00:00.000Z',
      operator: 'operator-handle',
      buildVersion: '1.0.0',
      runtime: 'electron-30',
      checklistPass: true,
      notes: 'checklist walked on packaged AppImage'
    }
    const report = baseReport({
      packaged: {
        windows: null,
        macos: null,
        linux: linuxRecord
      }
    })
    const evaluation = evaluateArchiveEpic44Gates({
      report,
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const packaged = Object.fromEntries(
      evaluation.proceduralGates
        .filter((row) => row.id.startsWith('packaged.'))
        .map((row) => [row.id, row.decision])
    )
    expect(packaged['packaged.linux']).toBe('PASS')
    expect(packaged['packaged.windows']).toBe('DEFER')
    expect(packaged['packaged.macos']).toBe('DEFER')
    expect(evaluation.exitNonZero).toBe(false)
    expect(evaluation.packaged.linux).toEqual(linuxRecord)
  })

  it('BLOCKS packaged OS when the operator record fails the checklist', () => {
    const failingRecord: Epic44PlatformRecord = {
      os: 'macos',
      recordedAt: '2026-09-04T12:00:00.000Z',
      operator: 'operator-handle',
      buildVersion: '1.0.0',
      runtime: 'electron-30',
      checklistPass: false,
      notes: 'maintenance actions did not complete'
    }
    const report = baseReport({
      packaged: { windows: null, macos: failingRecord, linux: null }
    })
    const evaluation = evaluateArchiveEpic44Gates({
      report,
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const macos = evaluation.proceduralGates.find((row) => row.id === 'packaged.macos')
    expect(macos?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('macos'))).toBe(true)
  })

  it('refuses fabricated sqlite_vector / sidecar_ann PASS in the retrieval report', () => {
    const retrieval = baseRetrievalReport()
    retrieval.rows = retrieval.rows.map((row) =>
      row.profileId === 'sqlite_vector'
        ? {
            ...row,
            status: 'ok',
            recallAt1: 1,
            mrr: 1,
            queryLatencyMsP95: 1,
            indexBuildMs: 1,
            rssBytes: 1,
            diskBytes: 1,
            updateMs: 1,
            deleteMs: 1,
            rebuildMs: 1,
            rowCount: 1
          }
        : row
    )
    const retrievalEvaluation = evaluateRetrieval(retrieval)
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport({ retrieval, retrievalEvaluation }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const retrievalRow = evaluation.capabilities.find((row) => row.capability === 'retrieval')
    expect(retrievalRow?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.toLowerCase().includes('sqlite_vector'))).toBe(true)
  })

  it('BLOCKs search when e2e recall falls below thresholds and requires lexical fallback', () => {
    const e2e = goodE2E()
    e2e.search.recallAt1 = 0.5
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport({ e2e }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const search = evaluation.capabilities.find((row) => row.capability === 'search')
    expect(search?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
    // Fail-closed: canonical review is still usable, and lexical fallback stays available.
    expect(evaluation.failClosed.reviewUsable).toBe(true)
    expect(evaluation.failClosed.lexicalOrStructuredFallbackAvailable).toBe(true)
  })

  it('BLOCKs when the privacy soak reports remaining private text after cascade', () => {
    const e2e = goodE2E()
    e2e.privacy.privateTextRemainsAfterCascade = true
    e2e.privacy.chunksRemainingForDeletedRun = 3
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport({ e2e }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(
      evaluation.exitReasons.some((r) => r.toLowerCase().includes('private text remains'))
    ).toBe(true)
  })

  it('refuses reports that leaked private snippets into the report body', () => {
    const e2e = goodE2E()
    e2e.privacy.snippetsInReport = 2
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport({ e2e }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('snippets'))).toBe(true)
  })

  it('flags fail-closed violation when policy tries to gate review off on capability failure', () => {
    const policy = loadEpic44Policy()
    policy.failClosed.reviewGatedOffByCapabilityFailure = true
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport(),
      policy,
      thresholds: loadEpic44Thresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(
      evaluation.exitReasons.some((r) =>
        r.toLowerCase().includes('reviewgatedoffbycapabilityfailure')
      )
    ).toBe(true)
    const review = evaluation.capabilities.find((row) => row.capability === 'review')
    expect(review?.decision).toBe('BLOCKED')
  })

  it('BLOCKs when the retrieval evaluation is missing or exits non-zero', () => {
    const missing = evaluateArchiveEpic44Gates({
      report: baseReport({ retrieval: null, retrievalEvaluation: null }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const retrieval = missing.capabilities.find((row) => row.capability === 'retrieval')
    expect(retrieval?.decision).toBe('BLOCKED')
    expect(missing.exitNonZero).toBe(true)
  })

  it('BLOCKs live concurrency when ingest did not yield under asrBusy', () => {
    const e2e = goodE2E()
    e2e.liveConcurrency.ingestPausedUnderAsrBusy = false
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport({ e2e }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const live = evaluation.capabilities.find((row) => row.capability === 'liveConcurrency')
    expect(live?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('BLOCKs collections when a reference-only export leaks private text', () => {
    const e2e = goodE2E()
    e2e.collections.privateTextLeaks = 1
    e2e.collections.referenceOnlyExportsRedact = false
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport({ e2e }),
      policy: loadEpic44Policy(),
      thresholds: loadEpic44Thresholds()
    })
    const collections = evaluation.capabilities.find((row) => row.capability === 'collections')
    expect(collections?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('capability record mirrors the on-disk policy (VRS-227 parity contract)', () => {
    const policy = loadEpic44Policy()
    const record = EPIC44_ARCHIVE_CAPABILITY_RECORD

    expect(record.policyVersion).toBe(policy.policyVersion)
    expect(record.evidenceDesignation).toBe(policy.evidenceDesignation)
    expect(record.sourceTicket).toBe(policy.sourceTicket)
    expect(record.requirePackagedRecordForPromotion).toBe(
      policy.vrs274.requirePackagedRecordForPromotion
    )
    expect(record.forbidFabricatedPackagedPass).toBe(policy.vrs274.forbidFabricatedPackagedPass)

    for (const capability of EPIC44_ARCHIVE_CAPABILITIES) {
      expect(record.capabilities[capability].decision).toBe(
        policy.capabilities[capability].decision
      )
      expect(record.capabilities[capability].safeDefault).toBe(
        policy.capabilities[capability].safeDefault
      )
    }
    for (const os of EPIC44_PACKAGED_OS_IDS) {
      const gateId = `packaged.${os}` as const
      expect(record.packaged[os as Epic44PackagedOsId].decision).toBe(
        policy.proceduralGates[gateId].decision
      )
      expect(record.packaged[os as Epic44PackagedOsId].operatorRecordable).toBe(
        policy.proceduralGates[gateId].operatorRecordable === true
      )
    }
  })

  it('exits non-zero when policy version drifts away from v1', () => {
    const policy = loadEpic44Policy()
    policy.policyVersion = 'v2-experimental'
    const evaluation = evaluateArchiveEpic44Gates({
      report: baseReport(),
      policy,
      thresholds: loadEpic44Thresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('policyVersion'))).toBe(true)
  })
})

describe('platformRecordFromShape (packaged-OS honesty)', () => {
  const valid = {
    schemaVersion: 1 as const,
    os: 'linux' as const,
    recordedAt: '2026-09-04T12:00:00.000Z',
    operator: 'op',
    buildVersion: '1.0.0',
    runtime: 'electron-30',
    checklist: {
      ftsSearchWorks: true,
      exactMatrixWorksInWorkspace: true,
      lexicalFallbackWhenSemanticUnavailable: true,
      archiveWorkspaceOpens: true,
      maintenanceActionsWork: true
    },
    notes: 'ok'
  }

  it('accepts strict boolean true checklist and sets checklistPass', () => {
    const record = platformRecordFromShape(valid, 'linux')
    expect(record?.checklistPass).toBe(true)
    expect(record?.os).toBe('linux')
  })

  it('rejects truthy non-boolean checklist values (no false PASS)', () => {
    const forged = {
      ...valid,
      checklist: {
        ...valid.checklist,
        ftsSearchWorks: 'false' as unknown as boolean
      }
    }
    expect(platformRecordFromShape(forged, 'linux')).toBeNull()
  })

  it('rejects os mismatch against the filename slot', () => {
    expect(platformRecordFromShape(valid, 'windows')).toBeNull()
  })

  it('rejects wrong schemaVersion', () => {
    expect(platformRecordFromShape({ ...valid, schemaVersion: 2 }, 'linux')).toBeNull()
  })
})
