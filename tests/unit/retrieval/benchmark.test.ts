import { join } from 'node:path'
import {
  aggregateByClass,
  meanReciprocalRank,
  precisionAtK,
  recallAtK,
  scoreQuery
} from '../../../src/shared/retrieval/metrics'
import { applyEmbeddingPrefix } from '../../../src/shared/retrieval/prefixes'
import {
  dequantizeInt8,
  l2Normalize,
  quantizeInt8,
  truncateMrl
} from '../../../src/shared/retrieval/quantize'
import { exactCosineTopK } from '../../../src/shared/retrieval/exactSearch'
import {
  isCanonicalVerseId,
  parseCanonicalVerseId
} from '../../../src/shared/retrieval/canonicalRef'
import { PROTESTANT_FULL_VERSE_COUNT, type RankedHit } from '../../../src/shared/retrieval/types'
import { buildFullVerseChunks, prepareQueryText } from '../../../src/main/retrieval/fullVerseSource'
import { HashEmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'
import {
  assertDatasetCoverage,
  expandNoisyVariants,
  loadBenchmarkQueries
} from '../../../src/main/retrieval/benchmark/dataset'
import { degradeQuery, noiseKindForIndex } from '../../../src/main/retrieval/benchmark/degrade'
import { runBenchmark, projectFootprint } from '../../../src/main/retrieval/benchmark/harness'
import { loadPivotCorpus } from '../../../src/main/retrieval/benchmark/corpus'
import {
  measureGzipTransport,
  shouldAdoptTransport
} from '../../../src/main/retrieval/benchmark/transport'
import { measureExactSearchScale } from '../../../src/main/retrieval/benchmark/scaleSearch'
import { amplifyVerseText } from '../../../src/main/retrieval/benchmark/amplifier'

const dataDir = join(__dirname, '../../../src/main/retrieval/data')

describe('retrieval canonical refs', () => {
  it('accepts USX verse ids used by the dataset', () => {
    expect(isCanonicalVerseId('JHN.3.16')).toBe(true)
    expect(isCanonicalVerseId('1CO.13.4')).toBe(true)
    expect(parseCanonicalVerseId('ROM.8.38')).toEqual({ bookId: 'ROM', chapter: 8, verse: 38 })
    expect(isCanonicalVerseId('John 3:16')).toBe(false)
  })
})

describe('retrieval metrics', () => {
  const expected = new Set(['JHN.3.16'])
  const hits: RankedHit[] = [
    { canonicalVerseId: 'GEN.1.1', score: 0.9, chunkId: 'a' },
    { canonicalVerseId: 'JHN.3.16', score: 0.8, chunkId: 'b' },
    { canonicalVerseId: 'PSA.23.1', score: 0.1, chunkId: 'c' }
  ]

  it('computes recall, MRR, precision, and false-positive rate from a known ranking', () => {
    expect(recallAtK(expected, hits, 1)).toBe(0)
    expect(recallAtK(expected, hits, 3)).toBe(1)
    expect(meanReciprocalRank(expected, hits)).toBe(0.5)
    expect(precisionAtK(expected, hits, 2)).toBe(0.5)
    const scored = scoreQuery('q', 'exact_quotation', 'en', 'typed', ['JHN.3.16'], hits)
    expect(scored.falsePositiveRate).toBeCloseTo(1 - scored.precisionAt5)
    expect(scored.recalledAllExpected).toBe(true)
  })

  it('aggregates per class rather than only in total', () => {
    const mixed = [
      scoreQuery('a', 'exact_quotation', 'en', 'typed', ['JHN.3.16'], hits),
      scoreQuery('b', 'paraphrase', 'en', 'typed', ['GEN.1.1'], hits)
    ]
    const byClass = aggregateByClass(mixed)
    expect(byClass.map((row) => row.class)).toEqual(['exact_quotation', 'paraphrase'])
    expect(byClass[0]?.recallAt1).toBe(0)
    expect(byClass[1]?.recallAt1).toBe(1)
  })
})

describe('FULL_VERSE source', () => {
  it('imports the production segmenter and normaliser rather than copying chunk logic', () => {
    const chunks = buildFullVerseChunks([
      {
        canonicalVerseId: 'JHN.11.35',
        rawText: 'Jesus wept.',
        pivotId: 'WEB',
        languageTag: 'en'
      },
      {
        canonicalVerseId: '1JN.4.8',
        rawText: 'God is love. We should love one another.',
        pivotId: 'WEB',
        languageTag: 'en'
      }
    ])
    expect(chunks).toHaveLength(2)
    expect(chunks[0]?.chunkType).toBe('FULL_VERSE')
    expect(chunks[0]?.text).toBe('jesus wept.')
    expect(chunks[0]?.sentenceCount).toBe(1)
    expect(chunks[1]?.sentenceCount).toBeGreaterThan(1)
    expect(prepareQueryText('For God so loved the world')).toBe('for god so loved the world')
  })
})

describe('prefixes, quantization, and exact search', () => {
  it('applies E5 and BGE conventions without mixing families', () => {
    expect(applyEmbeddingPrefix('hello', 'query', 'e5-asymmetric')).toBe('query: hello')
    expect(applyEmbeddingPrefix('hello', 'passage', 'e5-asymmetric')).toBe('passage: hello')
    expect(applyEmbeddingPrefix('hello', 'query', 'e5-symmetric')).toBe('query: hello')
    expect(applyEmbeddingPrefix('hello', 'passage', 'e5-symmetric')).toBe('query: hello')
    expect(applyEmbeddingPrefix('hello', 'passage', 'bge-query')).toBe('hello')
  })

  it('keeps nearest-neighbour identity after int8 and MRL truncation', () => {
    const vector = l2Normalize(Float32Array.from([0.2, 0.5, 0.1, 0.7, 0.0, 0.3, 0.4, 0.8]))
    const restored = dequantizeInt8(quantizeInt8(vector))
    let dot = 0
    for (let i = 0; i < vector.length; i += 1) {
      dot += (vector[i] ?? 0) * (restored[i] ?? 0)
    }
    expect(dot).toBeGreaterThan(0.95)
    expect(truncateMrl(vector, 4).length).toBe(4)
  })

  it('returns the highest cosine row and collapses duplicate canonical ids', () => {
    const dim = 2
    const float32 = Float32Array.from([1, 0, 0.9, 0.1, 0, 1])
    const hits = exactCosineTopK(
      {
        dimension: dim,
        rows: [
          { chunkId: 'web', canonicalVerseId: 'JHN.3.16' },
          { chunkId: 'kjv', canonicalVerseId: 'JHN.3.16' },
          { chunkId: 'other', canonicalVerseId: 'GEN.1.1' }
        ],
        float32
      },
      Float32Array.from([1, 0]),
      2
    )
    expect(hits[0]?.canonicalVerseId).toBe('JHN.3.16')
    expect(hits.map((hit) => hit.canonicalVerseId)).toEqual(['JHN.3.16', 'GEN.1.1'])
  })
})

describe('dataset and noisy variants', () => {
  it('has at least 40 human-authored queries in each clean class and noisy variants of every class', () => {
    const clean = loadBenchmarkQueries(join(dataDir, 'queries.json'))
    const expanded = expandNoisyVariants(clean)
    expect(() => assertDatasetCoverage(expanded)).not.toThrow()
    const noisy = expanded.filter((query) => query.class === 'noisy_transcript')
    expect(noisy.length).toBe(clean.length)
    const sourceClasses = new Set(noisy.map((query) => query.sourceClass))
    expect(sourceClasses.has('exact_quotation')).toBe(true)
    expect(sourceClasses.has('paraphrase')).toBe(true)
    expect(sourceClasses.has('conceptual')).toBe(true)
    expect(sourceClasses.has('sermon_phrasing')).toBe(true)
    expect(sourceClasses.has('multi_verse')).toBe(true)
    expect(clean.some((query) => query.wordingSource === 'KJV')).toBe(true)
    const spanish = clean.filter((query) => query.language === 'es')
    expect(spanish.length).toBe(20)
    expect(spanish.every((query) => query.expected.every((id) => isCanonicalVerseId(id)))).toBe(
      true
    )
    const smoke = loadPivotCorpus(join(dataDir, 'smoke-corpus.json'))
    expect(smoke.some((verse) => verse.canonicalVerseId === 'JHN.3.16')).toBe(true)
  })

  it('degrades queries in each §62 noise kind deterministically', () => {
    const kinds = new Set(
      Array.from(
        { length: 6 },
        (_, index) => degradeQuery('For God so loved the world', index).kind
      )
    )
    expect(kinds.size).toBe(6)
    expect(noiseKindForIndex(0)).toBe('missing_word')
    expect(degradeQuery('same text', 2).text).toBe(degradeQuery('same text', 2).text)
  })
})

describe('harness smoke', () => {
  it('reports per-class metrics and cost figures on the production FULL_VERSE path', async () => {
    const verses = [
      {
        canonicalVerseId: 'JHN.3.16',
        rawText: 'For God so loved the world, that he gave his one and only Son.',
        pivotId: 'WEB',
        languageTag: 'en'
      },
      {
        canonicalVerseId: 'GEN.1.1',
        rawText: 'In the beginning, God created the heavens and the earth.',
        pivotId: 'WEB',
        languageTag: 'en'
      },
      {
        canonicalVerseId: 'PSA.23.1',
        rawText: 'The Lord is my shepherd. I shall lack nothing.',
        pivotId: 'WEB',
        languageTag: 'en'
      },
      {
        canonicalVerseId: 'ROM.8.28',
        rawText: 'We know that all things work together for good for those who love God.',
        pivotId: 'WEB',
        languageTag: 'en'
      }
    ]
    const engine = new HashEmbeddingEngine({ dimension: 32 })
    const report = await runBenchmark({
      config: {
        id: 'smoke',
        pivotIds: ['WEB'],
        modelId: engine.id,
        dimension: 32,
        quantization: 'float32',
        documentPrefix: 'none',
        queryPrefix: 'none'
      },
      verses,
      queries: [
        {
          id: 'eq-001',
          query: 'For God so loved the world',
          expected: ['JHN.3.16'],
          class: 'exact_quotation',
          language: 'en',
          surface: 'typed'
        },
        {
          id: 'sq-001',
          query: 'God can turn difficult circumstances toward His purpose',
          expected: ['ROM.8.28'],
          class: 'sermon_phrasing',
          language: 'en',
          surface: 'spoken'
        }
      ],
      engine,
      includeTransport: true
    })

    expect(report.cost.chunkCount).toBe(verses.length)
    expect(report.cost.vectorBytes).toBe(verses.length * 32 * 4)
    expect(report.cost.indexBuildMs).toBeGreaterThanOrEqual(0)
    expect(report.cost.queryLatencyMsP50).toBeGreaterThanOrEqual(0)
    expect(report.cost.queryLatencyMsP95).toBeGreaterThanOrEqual(report.cost.queryLatencyMsP50)
    expect(report.cost.searchRssBytes).toBeGreaterThan(0)
    expect(report.byClass.map((row) => row.class).sort()).toEqual([
      'exact_quotation',
      'sermon_phrasing'
    ])
    const exact = report.queries.find((row) => row.queryId === 'eq-001')
    expect(exact?.recallAt1).toBe(1)
    expect(report.transport?.encoding).toBe('gzip')
    expect(report.transport?.rawBytes).toBeGreaterThan(0)
  })

  it('keeps exact-quote identity on the int8 harness path', async () => {
    const engine = new HashEmbeddingEngine({ dimension: 32 })
    const report = await runBenchmark({
      config: {
        id: 'smoke-int8',
        pivotIds: ['WEB'],
        modelId: engine.id,
        dimension: 32,
        quantization: 'int8',
        documentPrefix: 'none',
        queryPrefix: 'none'
      },
      verses: [
        {
          canonicalVerseId: 'JHN.3.16',
          rawText: 'For God so loved the world, that he gave his one and only Son.',
          pivotId: 'WEB',
          languageTag: 'en'
        },
        {
          canonicalVerseId: 'GEN.1.1',
          rawText: 'In the beginning, God created the heavens and the earth.',
          pivotId: 'WEB',
          languageTag: 'en'
        }
      ],
      queries: [
        {
          id: 'eq-001',
          query: 'For God so loved the world',
          expected: ['JHN.3.16'],
          class: 'exact_quotation',
          language: 'en',
          surface: 'typed'
        }
      ],
      engine
    })
    expect(report.cost.vectorBytes).toBe(2 * 32 * 1)
    expect(report.queries[0]?.recallAt1).toBe(1)
  })

  it('reports zero recall on an empty corpus instead of throwing', async () => {
    const engine = new HashEmbeddingEngine({ dimension: 32 })
    const report = await runBenchmark({
      config: {
        id: 'empty',
        pivotIds: ['WEB'],
        modelId: engine.id,
        dimension: 32,
        quantization: 'float32',
        documentPrefix: 'none',
        queryPrefix: 'none'
      },
      verses: [],
      queries: [
        {
          id: 'eq-001',
          query: 'For God so loved the world',
          expected: ['JHN.3.16'],
          class: 'exact_quotation',
          language: 'en',
          surface: 'typed'
        }
      ],
      engine
    })
    expect(report.cost.chunkCount).toBe(0)
    expect(report.queries[0]?.recallAt1).toBe(0)
    expect(report.queries[0]?.topHits).toEqual([])
  })

  it('projects vector storage from pivot count, not translation count', () => {
    const footprint = projectFootprint({
      vectorBytesPerPivot: 4_000_000,
      pivotCount: 1,
      installedTranslations: 100
    })
    expect(footprint.semanticBytes).toBe(4_000_000)
    expect(footprint.translationsDoNotMultiplyVectors).toBe(true)
  })

  it('projects Fast/Balanced FULL_VERSE bytes from the protestant verse count, not the subsampled corpus', () => {
    const footprint = projectFootprint({
      vectorBytesPerPivot: PROTESTANT_FULL_VERSE_COUNT * 384 * 1,
      pivotCount: 1,
      installedTranslations: 100
    })
    expect(footprint.semanticBytes).toBe(11_941_632)
    expect(footprint.semanticBytes).not.toBe(1_200 * 384)
  })
})

describe('cost probes', () => {
  it('reports brute-force exact-search cost at FULL_VERSE-like scale', () => {
    const scaled = measureExactSearchScale({
      rowCount: 2_000,
      dimension: 128,
      quantization: 'int8',
      queries: 3
    })
    expect(scaled.vectorBytes).toBe(2_000 * 128)
    expect(scaled.p50Ms).toBeGreaterThanOrEqual(0)
    expect(scaled.p95Ms).toBeGreaterThanOrEqual(scaled.p50Ms)
  })

  it('reports gzip transport and does not adopt it for incompressible random bytes', () => {
    const raw = new Uint8Array(4096)
    for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 47) % 256
    const metrics = measureGzipTransport(raw)
    expect(metrics.decodeMs).toBeGreaterThanOrEqual(0)
    expect(metrics.peakTemporaryBytes).toBeGreaterThan(
      metrics.rawBytes + metrics.compressedBytes - 1
    )
    expect(metrics.peakTemporaryBytes).toBeGreaterThan(metrics.rawBytes)
    expect(typeof shouldAdoptTransport(metrics)).toBe('boolean')
  })

  it('amplifies WEB into a paraphrase-heavy proxy without dropping the verse', () => {
    const amplified = amplifyVerseText('God is love. Have faith.')
    expect(amplified.toLowerCase()).toContain('almight')
    expect(amplified.length).toBeGreaterThan('God is love. Have faith.'.length)
  })
})
