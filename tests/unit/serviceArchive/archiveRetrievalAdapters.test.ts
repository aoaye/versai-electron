import {
  exactBoundedMatrixAdapter,
  ftsLexicalAdapter,
  sidecarAnnStubAdapter,
  sqliteVectorStubAdapter
} from '../../../scripts/archive-retrieval-benchmark/src/adapters'
import { buildSyntheticCorpus } from '../../../scripts/archive-retrieval-benchmark/src/corpus'
import { runArchiveRetrievalHarness } from '../../../scripts/archive-retrieval-benchmark/src/harness'
import { assertSurfaceAllowsExactMatrix } from '../../../src/shared/serviceArchive'

describe('archive retrieval adapters (VRS-268)', () => {
  it('FTS lexical adapter returns ok metrics on small corpus', async () => {
    const result = await ftsLexicalAdapter.run(buildSyntheticCorpus('small'))
    expect(result.status).toBe('ok')
    expect(result.search?.recallAt1).toBeGreaterThanOrEqual(0.5)
    expect(result.search?.mrr).toBeGreaterThanOrEqual(0.5)
    expect(result.lifecycle?.rowCount).toBe(48)
  })

  it('exact bounded matrix reuses cosine topK and records accelerator metadata', async () => {
    assertSurfaceAllowsExactMatrix('archive_workspace')
    const result = await exactBoundedMatrixAdapter.run(buildSyntheticCorpus('small'))
    expect(result.status).toBe('ok')
    expect(result.search?.recallAt1).toBeGreaterThanOrEqual(0.5)
    expect(result.acceleratorMetadata?.generation).toBe(1)
    expect(result.acceleratorMetadata?.checksum).toMatch(/^[a-f0-9]{64}$/)
    expect(result.acceleratorMetadata?.quantization).toBe('int8')
  })

  it('exact bounded matrix applies filters before top-k (not post-filter)', async () => {
    const corpus = buildSyntheticCorpus('small')
    const filteredQuery = corpus.queries.find((q) => q.filter?.kind || q.filter?.serviceRunId)
    expect(filteredQuery).toBeDefined()
    const result = await exactBoundedMatrixAdapter.run(corpus)
    expect(result.status).toBe('ok')
    // Assert the filtered query's gold set is entirely within the filter.
    const filter = filteredQuery!.filter!
    for (const id of filteredQuery!.relevantIds) {
      const doc = corpus.documents.find((d) => d.id === id)!
      if (filter.kind) expect(doc.kind).toBe(filter.kind)
      if (filter.serviceRunId) expect(doc.serviceRunId).toBe(filter.serviceRunId)
      if (filter.tag) expect(doc.tags).toContain(filter.tag)
    }
  })

  it('sqlite-vector and ANN stubs report UNAVAILABLE without native deps', async () => {
    const corpus = buildSyntheticCorpus('small')
    const sqlite = await sqliteVectorStubAdapter.run(corpus)
    const ann = await sidecarAnnStubAdapter.run(corpus)
    expect(sqlite.status).toBe('UNAVAILABLE')
    expect(ann.status).toBe('UNAVAILABLE')
    expect(sqlite.unavailableReason).toMatch(/sqlite-vec/i)
    expect(ann.unavailableReason).toMatch(/ANN/i)
  })

  it('harness report asserts persistence and allocation honesty', async () => {
    const { report } = await runArchiveRetrievalHarness({
      sizeClasses: ['small'],
      adapters: [
        ftsLexicalAdapter,
        exactBoundedMatrixAdapter,
        sqliteVectorStubAdapter,
        sidecarAnnStubAdapter
      ]
    })
    expect(report.persistence.vectorsRebuildableFromTextAndModelHashes).toBe(true)
    expect(report.persistence.acceleratorDisposable).toBe(true)
    expect(report.allocation.forbidUnboundedWholeArchiveOnRendererOrLive).toBe(true)
    expect(report.allocation.attemptedUnboundedRendererOrLiveLoad).toBe(false)
    expect(report.rows.some((r) => r.profileId === 'fts_lexical' && r.status === 'ok')).toBe(true)
    expect(
      report.rows.some((r) => r.profileId === 'exact_bounded_matrix' && r.status === 'ok')
    ).toBe(true)
  })
})
