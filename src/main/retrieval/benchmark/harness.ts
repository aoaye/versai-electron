import { aggregateByClass, percentile, scoreQuery } from '../../../shared/retrieval/metrics'
import { applyEmbeddingPrefix } from '../../../shared/retrieval/prefixes'
import {
  exactCosineTopK,
  vectorBytes,
  type ExactSearchIndex
} from '../../../shared/retrieval/exactSearch'
import { l2Normalize, quantizeInt8 } from '../../../shared/retrieval/quantize'
import type {
  BenchmarkConfig,
  BenchmarkQuery,
  BenchmarkReport,
  QueryMetric,
  VerseRecord
} from '../../../shared/retrieval/types'
import { maybeTruncate, type EmbeddingEngine } from '../embeddingEngine'
import { buildFullVerseChunks, prepareQueryText } from '../fullVerseSource'
import { generateChunks } from '../chunkGenerator'
import type { ChunkType } from '../../../shared/retrieval/types'
import { measureGzipTransport } from './transport'

export interface RunBenchmarkOptions {
  config: BenchmarkConfig
  verses: readonly VerseRecord[]
  queries: readonly BenchmarkQuery[]
  engine: EmbeddingEngine
  includeTransport?: boolean
  chunkTypes?: readonly ChunkType[]
  chunks?: ReturnType<typeof generateChunks>
}

function buildIndex(
  chunks: ReturnType<typeof buildFullVerseChunks>,
  vectors: Float32Array[],
  dimension: number,
  quantization: BenchmarkConfig['quantization']
): ExactSearchIndex {
  const rows = chunks.map((chunk) => ({
    chunkId: chunk.id,
    canonicalVerseId: chunk.canonicalVerseIds[0] ?? chunk.startVerseId,
    canonicalVerseIds: [...chunk.canonicalVerseIds]
  }))

  if (quantization === 'int8') {
    const int8 = new Int8Array(chunks.length * dimension)
    vectors.forEach((vector, index) => {
      int8.set(quantizeInt8(maybeTruncate(vector, dimension)), index * dimension)
    })
    return { dimension, rows, int8 }
  }

  const float32 = new Float32Array(chunks.length * dimension)
  vectors.forEach((vector, index) => {
    float32.set(l2Normalize(maybeTruncate(vector, dimension)), index * dimension)
  })
  return { dimension, rows, float32 }
}

export async function runBenchmark(options: RunBenchmarkOptions): Promise<BenchmarkReport> {
  const {
    config,
    verses,
    queries,
    engine,
    includeTransport,
    chunkTypes,
    chunks: provided
  } = options
  const chunks =
    provided ??
    (chunkTypes ? generateChunks(verses, { types: chunkTypes }) : buildFullVerseChunks(verses))
  const passageInputs = chunks.map((chunk) =>
    engine.appliesPrefixes
      ? chunk.text
      : applyEmbeddingPrefix(chunk.text, 'passage', config.documentPrefix)
  )

  const buildStarted = process.hrtime.bigint()
  const passageVectors = await engine.embed(passageInputs, 'passage')
  if (passageVectors.length !== chunks.length) {
    throw new Error('EmbeddingEngine returned a different row count than the chunk source')
  }
  const index = buildIndex(chunks, passageVectors, config.dimension, config.quantization)
  const indexBuildMs = Number(process.hrtime.bigint() - buildStarted) / 1e6

  const latencies: number[] = []
  const queryMetrics: QueryMetric[] = []
  let peakRss = process.memoryUsage().rss

  for (const query of queries) {
    const prepared = prepareQueryText(query.query, query.language)
    const queryInput = engine.appliesPrefixes
      ? prepared
      : applyEmbeddingPrefix(prepared, 'query', config.queryPrefix)
    const started = process.hrtime.bigint()
    const embedded = await engine.embed([queryInput], 'query')
    const raw = embedded[0]
    if (!raw) {
      throw new Error(`EmbeddingEngine returned no vector for ${query.id}`)
    }
    const queryVector =
      config.quantization === 'int8'
        ? quantizeInt8(maybeTruncate(raw, config.dimension))
        : maybeTruncate(raw, config.dimension)
    const hits = exactCosineTopK(index, queryVector, 5)
    latencies.push(Number(process.hrtime.bigint() - started) / 1e6)
    peakRss = Math.max(peakRss, process.memoryUsage().rss)
    queryMetrics.push(
      scoreQuery(
        query.id,
        query.class,
        query.language,
        query.surface,
        query.expected,
        hits,
        query.wordingSource
      )
    )
  }

  const bytesPerValue = config.quantization === 'int8' ? 1 : 4
  const rawMatrix =
    config.quantization === 'int8'
      ? (index.int8 ?? new Int8Array())
      : (index.float32 ?? new Float32Array())

  return {
    config,
    cost: {
      chunkCount: chunks.length,
      vectorBytes: vectorBytes(chunks.length, config.dimension, bytesPerValue),
      indexBuildMs,
      queryLatencyMsP50: percentile(latencies, 50),
      queryLatencyMsP95: percentile(latencies, 95),
      searchRssBytes: peakRss
    },
    transport: includeTransport
      ? measureGzipTransport(new Uint8Array(rawMatrix.buffer))
      : undefined,
    byClass: aggregateByClass(queryMetrics),
    queries: queryMetrics
  }
}

export function projectFootprint(args: {
  vectorBytesPerPivot: number
  pivotCount: number
  installedTranslations: number
}): {
  semanticBytes: number
  translationsDoNotMultiplyVectors: true
  installedTranslations: number
} {
  return {
    semanticBytes: args.vectorBytesPerPivot * args.pivotCount,
    translationsDoNotMultiplyVectors: true,
    installedTranslations: args.installedTranslations
  }
}
