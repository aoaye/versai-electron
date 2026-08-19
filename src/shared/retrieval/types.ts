export const CHUNK_TYPES = [
  'FULL_VERSE',
  'SENTENCE',
  'PHRASE',
  'PHRASE_SPAN',
  'VERSE_SPAN'
] as const

export type ChunkType = (typeof CHUNK_TYPES)[number]

export const DEFAULT_CHUNK_PROFILE: readonly ChunkType[] = ['FULL_VERSE']

export const DESIGNATED_PIVOT_ID = 'WEB'

/** Protestant WEB verse count used to project FULL_VERSE index size, not the subsampled pivot corpus. */
export const PROTESTANT_FULL_VERSE_COUNT = 31_098

export type QueryClass =
  | 'exact_quotation'
  | 'paraphrase'
  | 'conceptual'
  | 'sermon_phrasing'
  | 'multi_verse'
  | 'noisy_transcript'

export type QuerySurface = 'typed' | 'spoken'

export type PrefixConvention = 'none' | 'e5-asymmetric' | 'e5-symmetric' | 'bge-query'

export type Quantization = 'float32' | 'int8'

export type EmbeddingRole = 'query' | 'passage'

export interface VerseRecord {
  canonicalVerseId: string
  rawText: string
  pivotId: string
  languageTag?: string | null
  normalizedText?: string | null
}

export interface RetrievalChunk {
  id: string
  chunkType: ChunkType
  canonicalVerseIds: readonly string[]
  pivotId: string
  text: string
  searchText: string
  sentenceCount: number
  startVerseId: string
  endVerseId: string
  startSegmentIndex: number | null
  endSegmentIndex: number | null
  contentHash: string
}

export interface BenchmarkQuery {
  id: string
  query: string
  expected: readonly string[]
  class: QueryClass
  language: string
  surface: QuerySurface
  wordingSource?: string
  provenance?: string
  sourceId?: string
  sourceClass?: QueryClass
}

export interface RankedHit {
  canonicalVerseId: string
  canonicalVerseIds?: readonly string[]
  score: number
  chunkId: string
}

export interface QueryMetric {
  queryId: string
  class: QueryClass
  language: string
  surface: QuerySurface
  wordingSource?: string
  recallAt1: number
  recallAt3: number
  recallAt5: number
  mrr: number
  precisionAt1: number
  precisionAt3: number
  precisionAt5: number
  falsePositiveRate: number
  recalledAllExpected: boolean
  topHits: RankedHit[]
}

export interface ClassMetrics {
  class: string
  queryCount: number
  recallAt1: number
  recallAt3: number
  recallAt5: number
  mrr: number
  precisionAt1: number
  precisionAt3: number
  precisionAt5: number
  falsePositiveRate: number
  recalledAllExpectedRate: number
}

export interface CostMetrics {
  chunkCount: number
  vectorBytes: number
  indexBuildMs: number
  queryLatencyMsP50: number
  queryLatencyMsP95: number
  searchRssBytes: number
}

export interface TransportMetrics {
  rawBytes: number
  compressedBytes: number
  ratio: number
  decodeMs: number
  peakTemporaryBytes: number
  encoding: 'gzip'
}

export interface BenchmarkConfig {
  id: string
  pivotIds: readonly string[]
  modelId: string
  dimension: number
  quantization: Quantization
  documentPrefix: PrefixConvention
  queryPrefix: PrefixConvention
}

export interface BenchmarkReport {
  config: BenchmarkConfig
  cost: CostMetrics
  transport?: TransportMetrics
  byClass: ClassMetrics[]
  queries: QueryMetric[]
}
