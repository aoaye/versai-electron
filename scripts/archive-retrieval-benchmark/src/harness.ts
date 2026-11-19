/**
 * Archive retrieval covering-matrix harness (VRS-268).
 */

import {
  ARCHIVE_RETRIEVAL_ALLOCATION_POLICY,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY
} from '../../../src/shared/serviceArchive/archiveRetrievalProfile'
import type {
  ArchiveRetrievalAdapterReportRow,
  ArchiveRetrievalGateReportLike
} from '../../../tests/harnesses/serviceArchive/archiveRetrievalGates/types'
import {
  exactBoundedMatrixAdapter,
  ftsLexicalAdapter,
  sidecarAnnStubAdapter,
  sqliteVectorStubAdapter,
  type ArchiveAdapterRunResult,
  type ArchiveRetrievalAdapter
} from './adapters/index'
import { buildSyntheticCorpus, type ArchiveSyntheticCorpus } from './corpus'

export const DEFAULT_ADAPTERS: readonly ArchiveRetrievalAdapter[] = [
  ftsLexicalAdapter,
  exactBoundedMatrixAdapter,
  sqliteVectorStubAdapter,
  sidecarAnnStubAdapter
]

function toReportRow(result: ArchiveAdapterRunResult): ArchiveRetrievalAdapterReportRow {
  return {
    profileId: result.profileId,
    status: result.status,
    corpusSize: result.corpusSize,
    recallAt1: result.search?.recallAt1 ?? null,
    mrr: result.search?.mrr ?? null,
    queryLatencyMsP95: result.search?.queryLatencyMsP95 ?? null,
    indexBuildMs: result.lifecycle?.indexBuildMs ?? null,
    rssBytes: result.lifecycle?.rssBytes ?? null,
    diskBytes: result.lifecycle?.diskBytes ?? null,
    updateMs: result.lifecycle?.updateMs ?? null,
    deleteMs: result.lifecycle?.deleteMs ?? null,
    rebuildMs: result.lifecycle?.rebuildMs ?? null,
    rowCount: result.lifecycle?.rowCount ?? null,
    unavailableReason: result.unavailableReason,
    acceleratorMetadata: result.acceleratorMetadata
  }
}

export async function runArchiveRetrievalHarness(options?: {
  adapters?: readonly ArchiveRetrievalAdapter[]
  sizeClasses?: readonly ('small' | 'medium')[]
  includeLarge?: boolean
  fixturePath?: string
}): Promise<{
  report: ArchiveRetrievalGateReportLike
  corpora: ArchiveSyntheticCorpus[]
  json: string
  markdown: string
}> {
  const adapters = options?.adapters ?? DEFAULT_ADAPTERS
  const sizeClasses = options?.sizeClasses ?? (['small', 'medium'] as const)
  const corpora: ArchiveSyntheticCorpus[] = sizeClasses.map((size) => buildSyntheticCorpus(size))
  if (options?.includeLarge) {
    corpora.push(buildSyntheticCorpus('large'))
  }

  const rows: ArchiveRetrievalAdapterReportRow[] = []
  let maxExactRows = 0

  for (const corpus of corpora) {
    for (const adapter of adapters) {
      const result = await adapter.run(corpus)
      if (result.profileId === 'exact_bounded_matrix' && result.lifecycle?.rowCount != null) {
        maxExactRows = Math.max(maxExactRows, result.lifecycle.rowCount)
      }
      rows.push(toReportRow(result))
    }
  }

  const report: ArchiveRetrievalGateReportLike = {
    version: 1,
    evidenceDesignation: 'synthetic-regression-only',
    configuration: {
      fixturePath: options?.fixturePath ?? 'fixtures/synthetic-corpus.v1.json',
      platform: process.platform,
      modelId: ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin,
      dimension: ARCHIVE_VECTOR_PERSISTENCE_POLICY.defaultDimension,
      quantization: ARCHIVE_VECTOR_PERSISTENCE_POLICY.defaultQuantization
    },
    persistence: {
      vectorsRebuildableFromTextAndModelHashes:
        ARCHIVE_VECTOR_PERSISTENCE_POLICY.vectorsRebuildableFromTextAndModelHashes,
      acceleratorDisposable: ARCHIVE_VECTOR_PERSISTENCE_POLICY.acceleratorDisposable,
      forbidOpaqueIdOnlyVectorStore: ARCHIVE_VECTOR_PERSISTENCE_POLICY.forbidOpaqueIdOnlyVectorStore
    },
    allocation: {
      forbidUnboundedWholeArchiveOnRendererOrLive:
        ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.forbidUnboundedWholeArchiveOnRendererOrLive,
      exactMatrixMaxRowsObserved: maxExactRows,
      attemptedUnboundedRendererOrLiveLoad: false
    },
    rows
  }

  const json = `${JSON.stringify(report, null, 2)}\n`
  const markdown = renderMarkdown(report)
  return { report, corpora, json, markdown }
}

function renderMarkdown(report: ArchiveRetrievalGateReportLike): string {
  const lines: string[] = [
    '# Archive retrieval harness report (VRS-268)',
    '',
    `- Evidence: ${report.evidenceDesignation}`,
    `- Model: ${report.configuration.modelId} @ ${report.configuration.dimension} ${report.configuration.quantization}`,
    `- Platform: ${report.configuration.platform}`,
    '',
    '| Profile | Size | Status | R@1 | MRR | p95 ms | rows |',
    '| ------- | ---- | ------ | --- | --- | ------ | ---- |'
  ]
  for (const row of report.rows) {
    lines.push(
      `| ${row.profileId} | ${row.corpusSize} | ${row.status} | ${fmt(row.recallAt1)} | ${fmt(row.mrr)} | ${fmt(row.queryLatencyMsP95)} | ${row.rowCount ?? '—'} |`
    )
  }
  lines.push('')
  lines.push('## Persistence / allocation')
  lines.push('')
  lines.push(
    `- vectorsRebuildableFromTextAndModelHashes: ${report.persistence.vectorsRebuildableFromTextAndModelHashes}`
  )
  lines.push(`- acceleratorDisposable: ${report.persistence.acceleratorDisposable}`)
  lines.push(
    `- forbidUnboundedWholeArchiveOnRendererOrLive: ${report.allocation.forbidUnboundedWholeArchiveOnRendererOrLive}`
  )
  lines.push(
    `- attemptedUnboundedRendererOrLiveLoad: ${report.allocation.attemptedUnboundedRendererOrLiveLoad}`
  )
  lines.push('')
  return `${lines.join('\n')}\n`
}

function fmt(value: number | null): string {
  if (value === null || value === undefined) return '—'
  return typeof value === 'number' ? value.toFixed(3) : String(value)
}
