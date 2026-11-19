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

export type PrefixConvention =
  | 'none'
  | 'e5-asymmetric'
  | 'e5-symmetric'
  | 'bge-query'
  | 'gemma-retrieval'

export type Quantization = 'float32' | 'int8'

export type EmbeddingRole = 'query' | 'passage'

export type ModelTier = 'fast' | 'balanced' | 'accurate'

export type ModelInstallPhase =
  | 'not_installed'
  | 'downloading'
  | 'verifying'
  | 'installed'
  | 'failed'
  | 'active'

/** Version string for the default FULL_VERSE persist profile (VRS-126). */
export const DEFAULT_CHUNK_PROFILE_VERSION = 'full_verse_v1'

/** Binary matrix format version consumed by VRS-128. */
export const VECTOR_ARTIFACT_FORMAT_VERSION = 1

export interface IndexKey {
  modelId: string
  pivotId: string
  dimension: number
  quantization: Quantization
  chunkProfileVersion: string
  formatVersion: number
}

export interface VectorArtifactDescriptor {
  indexKey: IndexKey
  rawByteCount: number
  rawSha256: string
  downloadUrl: string
  /** VRS-125 rejected transport envelopes; keep for forward compatibility. */
  transportEncoding?: 'none'
  transportByteCount?: number
  transportSha256?: string
}

export interface ModelManifest {
  id: string
  tier: ModelTier
  displayName: string
  hfModelId: string
  languages: readonly string[]
  nativeDimension: number
  embeddingDimension: number
  quantization: Quantization
  documentPrefix: PrefixConvention
  queryPrefix: PrefixConvention
  crossLingual: boolean
  mrlTruncateTo?: number
  vectorArtifacts: readonly VectorArtifactDescriptor[]
}

export function serializeIndexKey(key: IndexKey): string {
  return [
    key.modelId,
    key.pivotId,
    String(key.dimension),
    key.quantization,
    key.chunkProfileVersion,
    String(key.formatVersion)
  ].join('|')
}

/** Filesystem-safe stem for `.bin` artifact files across Windows, macOS, and Linux. */
export function indexKeyFileStem(key: IndexKey): string {
  return serializeIndexKey(key).replace(/[^a-zA-Z0-9._-]+/g, '_')
}

export function indexKeysEqual(a: IndexKey, b: IndexKey): boolean {
  return serializeIndexKey(a) === serializeIndexKey(b)
}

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
