import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  evaluateArchiveRetrievalGates,
  type ArchiveRetrievalCapabilityPolicy,
  type ArchiveRetrievalGateReportLike,
  type ArchiveRetrievalThresholds
} from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates'

const policyPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/capability-policy.v1.json'
)
const thresholdsPath = join(
  __dirname,
  '../../../scripts/archive-retrieval-benchmark/thresholds.v1.json'
)

function loadPolicy(): ArchiveRetrievalCapabilityPolicy {
  return JSON.parse(readFileSync(policyPath, 'utf8')) as ArchiveRetrievalCapabilityPolicy
}

function loadThresholds(): ArchiveRetrievalThresholds {
  return JSON.parse(readFileSync(thresholdsPath, 'utf8')) as ArchiveRetrievalThresholds
}

function baseReport(
  overrides: Partial<ArchiveRetrievalGateReportLike> = {}
): ArchiveRetrievalGateReportLike {
  const measured = (
    profileId: 'fts_lexical' | 'exact_bounded_matrix',
    size: 'small' | 'medium'
  ): ArchiveRetrievalGateReportLike['rows'][number] => ({
    profileId,
    status: 'ok' as const,
    corpusSize: size,
    recallAt1: 0.8,
    mrr: 0.75,
    queryLatencyMsP95: 5,
    indexBuildMs: 20,
    rssBytes: 4_000_000,
    diskBytes: 100_000,
    updateMs: 5,
    deleteMs: 5,
    rebuildMs: 20,
    rowCount: size === 'small' ? 48 : 400
  })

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
      measured('fts_lexical', 'small'),
      measured('fts_lexical', 'medium'),
      measured('exact_bounded_matrix', 'small'),
      measured('exact_bounded_matrix', 'medium'),
      {
        profileId: 'sqlite_vector',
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
        unavailableReason: 'no sqlite-vec'
      },
      {
        profileId: 'sidecar_ann',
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
        unavailableReason: 'no ANN'
      }
    ],
    ...overrides
  }
}

describe('evaluateArchiveRetrievalGates (VRS-268)', () => {
  it('PASSes FTS + exact matrix and keeps stubs non-PASS on synthetic floors', () => {
    const evaluation = evaluateArchiveRetrievalGates({
      report: baseReport(),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    expect(byId.fts_lexical).toBe('PASS')
    expect(byId.exact_bounded_matrix).toBe('PASS')
    expect(byId.sqlite_vector).toBe('BLOCKED')
    expect(byId.sidecar_ann).toBe('DEFER')
    expect(evaluation.persistenceOk).toBe(true)
    expect(evaluation.allocationOk).toBe(true)
    expect(evaluation.exitNonZero).toBe(false)
  })

  it('exits non-zero when required FTS regression fails', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'fts_lexical' ? { ...row, recallAt1: 0.1 } : row
    )
    const evaluation = evaluateArchiveRetrievalGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'fts_lexical')?.decision).toBe(
      'BLOCKED'
    )
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('exits non-zero when harness attempts unbounded renderer/Live load', () => {
    const evaluation = evaluateArchiveRetrievalGates({
      report: baseReport({
        allocation: {
          forbidUnboundedWholeArchiveOnRendererOrLive: true,
          exactMatrixMaxRowsObserved: 400,
          attemptedUnboundedRendererOrLiveLoad: true
        }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.allocationOk).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('exits non-zero if sqlite_vector fabricates PASS', () => {
    const report = baseReport()
    report.rows = report.rows.map((row) =>
      row.profileId === 'sqlite_vector'
        ? {
            ...row,
            status: 'ok' as const,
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
    const evaluation = evaluateArchiveRetrievalGates({
      report,
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('sqlite_vector'))).toBe(true)
  })
})
