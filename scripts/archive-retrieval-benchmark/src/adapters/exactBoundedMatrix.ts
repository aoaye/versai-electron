/**
 * Exact bounded in-memory matrix adapter (VRS-268).
 * Reuses shared exactCosineTopK + HashEmbeddingEngine patterns.
 */

import { createHash } from 'node:crypto'
import { HashEmbeddingEngine } from '../../../../src/main/retrieval/embeddingEngine'
import { exactCosineTopK } from '../../../../src/shared/retrieval/exactSearch'
import { quantizeInt8 } from '../../../../src/shared/retrieval/quantize'
import {
  ARCHIVE_RETRIEVAL_ALLOCATION_POLICY,
  assertSurfaceAllowsExactMatrix
} from '../../../../src/shared/serviceArchive/archiveRetrievalProfile'
import type { ArchiveSyntheticCorpus } from '../corpus'
import {
  estimateRssBytes,
  percentile,
  scoreMrr,
  scoreRecallAt1,
  type ArchiveAdapterRunResult,
  type ArchiveRetrievalAdapter,
  type ArchiveSearchHit
} from './types'

function filterDocs(
  corpus: ArchiveSyntheticCorpus,
  filter: ArchiveSyntheticCorpus['queries'][number]['filter']
): typeof corpus.documents {
  if (!filter) return corpus.documents
  return corpus.documents.filter((doc) => {
    if (filter.kind && doc.kind !== filter.kind) return false
    if (filter.serviceRunId && doc.serviceRunId !== filter.serviceRunId) return false
    if (filter.tag && !doc.tags.includes(filter.tag)) return false
    return true
  })
}

function checksumMatrix(int8: Int8Array): string {
  return createHash('sha256')
    .update(Buffer.from(int8.buffer, int8.byteOffset, int8.byteLength))
    .digest('hex')
}

export const exactBoundedMatrixAdapter: ArchiveRetrievalAdapter = {
  profileId: 'exact_bounded_matrix',
  async run(corpus) {
    // Policy assertion: this profile is for archive workspace / main, never renderer/Live.
    assertSurfaceAllowsExactMatrix('archive_workspace')

    if (corpus.documents.length > ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.exactMatrixMaxRows) {
      return {
        profileId: 'exact_bounded_matrix',
        status: 'BLOCKED',
        corpusSize: corpus.sizeClass,
        unavailableReason: `Corpus rows ${corpus.documents.length} exceed exactMatrixMaxRows ${ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.exactMatrixMaxRows}`
      }
    }

    const dimension = corpus.dimension
    const engine = new HashEmbeddingEngine({ dimension })
    const buildStarted = performance.now()
    const vectors = await engine.embed(
      corpus.documents.map((d) => d.text),
      'passage'
    )
    const int8 = new Int8Array(vectors.length * dimension)
    for (let i = 0; i < vectors.length; i += 1) {
      int8.set(quantizeInt8(vectors[i]!), i * dimension)
    }
    const indexBuildMs = performance.now() - buildStarted

    const latencies: number[] = []
    let recallSum = 0
    let mrrSum = 0
    let scoredQueries = 0

    const idToRow = new Map(corpus.documents.map((d, i) => [d.id, i]))

    for (const query of corpus.queries) {
      // Filter BEFORE top-k (match FTS adapter semantics) so constrained queries
      // search only the allowed set rather than post-filtering a global top-k.
      const filtered = filterDocs(corpus, query.filter)
      const allowed = new Set(filtered.map((d) => d.id))
      const relevant = query.relevantIds.filter((id) => allowed.has(id))
      if (relevant.length === 0) continue

      const filteredRows = filtered.map((doc) => ({
        chunkId: doc.id,
        canonicalVerseId: doc.id
      }))
      const filteredInt8 = new Int8Array(filtered.length * dimension)
      for (let i = 0; i < filtered.length; i += 1) {
        const srcIdx = idToRow.get(filtered[i]!.id)
        if (srcIdx === undefined) continue
        filteredInt8.set(int8.subarray(srcIdx * dimension, (srcIdx + 1) * dimension), i * dimension)
      }
      const filteredIndex = { dimension, rows: filteredRows, int8: filteredInt8 }

      const qVec = quantizeInt8((await engine.embed([query.text], 'query'))[0]!)
      const t0 = performance.now()
      const raw = exactCosineTopK(filteredIndex, qVec, 10)
      const hits: ArchiveSearchHit[] = raw.map((hit) => ({
        documentId: hit.chunkId,
        score: hit.score
      }))
      latencies.push(performance.now() - t0)
      recallSum += scoreRecallAt1(relevant, hits)
      mrrSum += scoreMrr(relevant, hits)
      scoredQueries += 1
    }

    // Lifecycle: update = re-embed one row; delete = shrink matrix; rebuild = full re-embed
    const updateStarted = performance.now()
    if (vectors[0]) {
      const updated = quantizeInt8(
        (await engine.embed([`${corpus.documents[0]?.text} updated`], 'passage'))[0]!
      )
      int8.set(updated, 0)
    }
    const updateMs = performance.now() - updateStarted

    const deleteStarted = performance.now()
    const shrunk = int8.subarray(dimension)
    void shrunk
    const deleteMs = performance.now() - deleteStarted

    const rebuildStarted = performance.now()
    const rebuilt = await engine.embed(
      corpus.documents.map((d) => d.text),
      'passage'
    )
    void rebuilt
    const rebuildMs = performance.now() - rebuildStarted

    latencies.sort((a, b) => a - b)
    const builtAt = new Date(0).toISOString()

    const result: ArchiveAdapterRunResult = {
      profileId: 'exact_bounded_matrix',
      status: 'ok',
      corpusSize: corpus.sizeClass,
      lifecycle: {
        indexBuildMs,
        updateMs,
        deleteMs,
        rebuildMs,
        rssBytes: estimateRssBytes(corpus.documents.length, dimension),
        diskBytes: int8.byteLength,
        rowCount: corpus.documents.length
      },
      search: {
        recallAt1: scoredQueries === 0 ? 0 : recallSum / scoredQueries,
        mrr: scoredQueries === 0 ? 0 : mrrSum / scoredQueries,
        queryLatencyMsP95: percentile(latencies, 95)
      },
      acceleratorMetadata: {
        generation: 1,
        checksum: checksumMatrix(int8),
        modelId: corpus.modelId,
        dimension,
        quantization: 'int8',
        builtAt
      }
    }

    return result
  }
}
