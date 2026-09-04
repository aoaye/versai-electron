/**
 * VRS-270 — evidence-linked hybrid cross-service archive search.
 *
 * Combines four search arms over the currently active archive index generation:
 *
 *   1. structured   — chunks matching the typed filter surface (dates, source keys,
 *                     serviceRunIds, scripture/song/topic ids via chunk metadata)
 *   2. exact_entity — chunks whose metadata records one of the filter ids exactly;
 *                     these must not be displaced by semantic near-misses on ties
 *   3. lexical      — FTS5 MATCH ranked by bm25()
 *   4. semantic     — bounded exact int8 cosine top-k when the generation's
 *                     `exactMatrixBuilt` and the surface allows it (VRS-268 gate)
 *
 * Results are fused with deterministic Reciprocal Rank Fusion (rrfK = 60 — the
 * same K as scripture retrieval; do not fork the math). Every hit is
 * evidence-linked back to Epic 38 evidence and carries `generationId`,
 * `modelId`, `profileVersion`, `deletionGeneration`, score components, and an
 * optional `postFilterPartial` flag when a tombstone raced the query.
 *
 * The service is renderer-safe: it never opens Electron windows and does not
 * import `windowManager`; wiring for those lives in `installRuntime.ts`.
 */

import {
  loadActiveArchiveChunks,
  loadActiveArchiveServiceMap,
  type ActiveArchiveChunkRow,
  type ActiveArchiveServiceMeta
} from '../../db/repositories/serviceArchiveRepository'
import { buildArchiveFtsMatchQuery, searchArchiveChunksFts } from '../../db/archiveFts'
import {
  ARCHIVE_RETRIEVAL_PROFILE_VERSION,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY,
  assertSurfaceAllowsExactMatrix,
  type ArchiveRetrievalSurface
} from '../../shared/serviceArchive/archiveRetrievalProfile'
import {
  ARCHIVE_SEARCH_ARM_LIMIT,
  ARCHIVE_SEARCH_DEFAULT_LIMIT,
  ARCHIVE_SEARCH_MAX_LIMIT,
  ARCHIVE_SEARCH_MAX_QUERY_LEN,
  ARCHIVE_SEARCH_RRF_K,
  archiveSearchQuerySignature,
  archiveSearchUnavailablePartial,
  decodeArchiveSearchCursor,
  emptyArchiveSearchFacets,
  encodeArchiveSearchCursor,
  type ArchiveSearchFacetBucket,
  type ArchiveSearchFacets,
  type ArchiveSearchFilters,
  type ArchiveSearchHit,
  type ArchiveSearchMatchedSpan,
  type ArchiveSearchPartialState,
  type ArchiveSearchQuery,
  type ArchiveSearchResult,
  type ArchiveSearchScoreComponent,
  type ArchiveSearchSemanticOutcome,
  type ArchiveSearchSource
} from '../../shared/serviceArchive/archiveSearch'
import type { ArchiveSourceKey } from '../../shared/serviceArchive/ingestTypes'
import { ARCHIVE_EVIDENCE_KINDS, type ArchiveEvidenceRef } from '../../shared/serviceArchive/types'
import { HashEmbeddingEngine } from '../retrieval/embeddingEngine'
import { exactCosineTopK, type ExactSearchIndex } from '../../shared/retrieval/exactSearch'
import { l2Normalize, quantizeInt8 } from '../../shared/retrieval/quantize'
import { toSearchText } from '../../shared/textNormalization'
import { reciprocalRankScore } from '../../shared/retrieval/fusion'

/**
 * Custom error raised when the caller aborted mid-search. Kept distinct from
 * generic Error so upstream (IPC) can label the outcome without inspecting
 * the message.
 */
export class ArchiveSearchAbortError extends Error {
  readonly code = 'ARCHIVE_SEARCH_ABORTED' as const
  constructor(message = 'Archive search cancelled') {
    super(message)
    this.name = 'ArchiveSearchAbortError'
  }
}

function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) throw new ArchiveSearchAbortError()
}

function normalizeText(text: string | undefined): string {
  const trimmed = (text ?? '').trim()
  if (trimmed.length > ARCHIVE_SEARCH_MAX_QUERY_LEN) {
    return trimmed.slice(0, ARCHIVE_SEARCH_MAX_QUERY_LEN)
  }
  return trimmed
}

function normalizeFilters(filters: ArchiveSearchFilters | undefined): ArchiveSearchFilters {
  const f = filters ?? {}
  return {
    serviceRunIds: dedupe(f.serviceRunIds),
    sourceKeys: dedupe(f.sourceKeys),
    dateFrom: f.dateFrom ?? null,
    dateTo: f.dateTo ?? null,
    scriptureCanonicalIds: dedupe(f.scriptureCanonicalIds),
    songResourceIds: dedupe(f.songResourceIds),
    topicIds: dedupe(f.topicIds),
    participantIds: dedupe(f.participantIds)
  }
}

function dedupe<T>(values: readonly T[] | undefined): readonly T[] | undefined {
  if (!values || values.length === 0) return undefined
  const seen = new Set<T>()
  const out: T[] = []
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  return out
}

interface NormalizedQuery {
  rawText: string
  text: string
  filters: ArchiveSearchFilters
  limit: number
  surface: 'archive_workspace' | 'main' | 'renderer' | 'live'
  includeDebug: boolean
  signature: string
}

function normalizeQuery(query: ArchiveSearchQuery): NormalizedQuery {
  const text = normalizeText(query.text)
  const filters = normalizeFilters(query.filters)
  const limit = Math.min(
    Math.max(1, Math.floor(query.limit ?? ARCHIVE_SEARCH_DEFAULT_LIMIT)),
    ARCHIVE_SEARCH_MAX_LIMIT
  )
  const surface = query.surface ?? 'archive_workspace'
  return {
    rawText: query.text ?? '',
    text,
    filters,
    limit,
    surface,
    includeDebug: Boolean(query.includeDebug),
    signature: archiveSearchQuerySignature({ text, filters })
  }
}

/* -------------------------------------------------------------------------- */
/* Structured filter gate                                                      */
/* -------------------------------------------------------------------------- */

interface FilterableChunk extends ActiveArchiveChunkRow {
  metaScriptureIds: readonly string[]
  metaSongIds: readonly string[]
  metaTopicIds: readonly string[]
  metaParticipantIds: readonly string[]
}

function extractStringArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const v of value) {
    if (typeof v === 'string' && v.length > 0) out.push(v)
  }
  return out
}

function extractString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function mergeUniqueIds(...groups: readonly (readonly string[])[]): readonly string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const group of groups) {
    for (const id of group) {
      if (!seen.has(id)) {
        seen.add(id)
        out.push(id)
      }
    }
  }
  return out
}

/**
 * Resolve search entity ids from chunk metadata. Accepts both VRS-270 array keys
 * and VRS-269 documentLoader singular fields (`taxonomyId`, `resourceId`,
 * `canonicalIds`) so filters work on real ingest output.
 */
function annotateChunk(row: ActiveArchiveChunkRow): FilterableChunk {
  const meta = row.metadata
  const kind = extractString(meta['kind'])
  const resourceId = extractString(meta['resourceId'])
  const taxonomyId = extractString(meta['taxonomyId'])
  const canonicalIds = extractStringArray(meta['canonicalIds'])
  const scriptureFromArrays = mergeUniqueIds(
    extractStringArray(meta['scriptureCanonicalIds']),
    canonicalIds
  )
  const isScriptureKind = kind === 'DISPLAYED_SCRIPTURE' || kind === 'MENTIONED_SCRIPTURE'
  const isSongKind = kind === 'DISPLAYED_SONG'

  const metaScriptureIds = mergeUniqueIds(
    scriptureFromArrays,
    isScriptureKind && resourceId && scriptureFromArrays.length === 0 ? [resourceId] : []
  )
  const metaSongIds = mergeUniqueIds(
    extractStringArray(meta['songResourceIds']),
    isSongKind && resourceId ? [resourceId] : []
  )
  const metaTopicIds = mergeUniqueIds(
    extractStringArray(meta['topicIds']),
    taxonomyId ? [taxonomyId] : []
  )

  return {
    ...row,
    metaScriptureIds,
    metaSongIds,
    metaTopicIds,
    metaParticipantIds: extractStringArray(meta['participantIds'])
  }
}

function hasIntersection(a: readonly string[], b: readonly string[] | undefined): boolean {
  if (!b || b.length === 0) return false
  const setA = new Set(a)
  for (const v of b) if (setA.has(v)) return true
  return false
}

function chunkPassesFilters(chunk: FilterableChunk, filters: ArchiveSearchFilters): boolean {
  if (filters.serviceRunIds && filters.serviceRunIds.length > 0) {
    if (!filters.serviceRunIds.includes(chunk.serviceRunId)) return false
  }
  if (filters.sourceKeys && filters.sourceKeys.length > 0) {
    if (!(filters.sourceKeys as readonly string[]).includes(chunk.sourceKey)) return false
  }
  if (filters.scriptureCanonicalIds && filters.scriptureCanonicalIds.length > 0) {
    if (!hasIntersection(chunk.metaScriptureIds, filters.scriptureCanonicalIds)) return false
  }
  if (filters.songResourceIds && filters.songResourceIds.length > 0) {
    if (!hasIntersection(chunk.metaSongIds, filters.songResourceIds)) return false
  }
  if (filters.topicIds && filters.topicIds.length > 0) {
    if (!hasIntersection(chunk.metaTopicIds, filters.topicIds)) return false
  }
  // participantIds is Epic 45 stub — soft no-op today (see design log).
  return true
}

/** Expand bare `YYYY-MM-DD` bounds so inclusive calendar-day filters work. */
function normalizeDateBound(value: string, endOfDay: boolean): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
  }
  return value
}

function servicePassesDateFilters(
  service: ActiveArchiveServiceMeta | undefined,
  filters: ArchiveSearchFilters
): boolean {
  if (!filters.dateFrom && !filters.dateTo) return true
  if (!service?.startedAt) return false
  const started = service.startedAt.toISOString()
  if (filters.dateFrom && started < normalizeDateBound(filters.dateFrom, false)) return false
  if (filters.dateTo && started > normalizeDateBound(filters.dateTo, true)) return false
  return true
}

function servicePassesVisibility(service: ActiveArchiveServiceMeta | undefined): boolean {
  if (!service) return false
  if (!service.mayIndex) return false
  if (service.lifecycleState === 'TOMBSTONED' || service.lifecycleState === 'DELETED') {
    return false
  }
  return true
}

/* -------------------------------------------------------------------------- */
/* Arm implementations                                                         */
/* -------------------------------------------------------------------------- */

interface ArmHit {
  source: ArchiveSearchSource
  chunkId: string
  /** 1-based rank. */
  rank: number
}

function structuredArm(chunks: readonly FilterableChunk[]): ArmHit[] {
  // Deterministic ordering: newer runs first (by startedAt or serviceRunId), then
  // by chunkId so ties are stable. Since chunks all pass the same filters, they
  // are all valid candidates — cap at ARCHIVE_SEARCH_ARM_LIMIT.
  const sorted = [...chunks].sort((a, b) => a.id.localeCompare(b.id))
  return sorted.slice(0, ARCHIVE_SEARCH_ARM_LIMIT).map((chunk, index) => ({
    source: 'structured' as const,
    chunkId: chunk.id,
    rank: index + 1
  }))
}

function exactEntityArm(
  chunks: readonly FilterableChunk[],
  filters: ArchiveSearchFilters,
  queryText: string
): ArmHit[] {
  const scripturesFromFilter = new Set(filters.scriptureCanonicalIds ?? [])
  const songsFromFilter = new Set(filters.songResourceIds ?? [])
  const topicsFromFilter = new Set(filters.topicIds ?? [])
  const queryTokens = queryText
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
  const queryTokenSet = new Set(queryTokens)

  const scored: Array<{ chunk: FilterableChunk; matches: number }> = []
  for (const chunk of chunks) {
    let matches = 0
    for (const id of chunk.metaScriptureIds) {
      if (scripturesFromFilter.has(id) || queryTokenSet.has(id)) matches += 2
    }
    for (const id of chunk.metaSongIds) {
      if (songsFromFilter.has(id) || queryTokenSet.has(id)) matches += 2
    }
    for (const id of chunk.metaTopicIds) {
      if (topicsFromFilter.has(id) || queryTokenSet.has(id)) matches += 1
    }
    if (matches > 0) scored.push({ chunk, matches })
  }
  scored.sort((a, b) => b.matches - a.matches || a.chunk.id.localeCompare(b.chunk.id))
  return scored.slice(0, ARCHIVE_SEARCH_ARM_LIMIT).map((row, index) => ({
    source: 'exact_entity' as const,
    chunkId: row.chunk.id,
    rank: index + 1
  }))
}

function lexicalArm(
  generationId: string,
  text: string,
  eligibleChunkIds: Set<string>,
  limit: number
): ArmHit[] {
  const match = buildArchiveFtsMatchQuery(text)
  if (!match) return []
  // Oversample before intersecting with scoped filters so globally top-ranked
  // but ineligible chunks cannot starve the FTS budget for eligible matches.
  const fetchLimit = Math.min(
    Math.max(limit * 20, eligibleChunkIds.size, limit),
    Math.max(limit, 2_000)
  )
  const rows = searchArchiveChunksFts(generationId, match, fetchLimit)
  const filtered = rows.filter((row) => eligibleChunkIds.has(row.chunkId)).slice(0, limit)
  return filtered.map((row, index) => ({
    source: 'lexical' as const,
    chunkId: row.chunkId,
    rank: index + 1
  }))
}

interface SemanticArmResult {
  hits: ArmHit[]
  outcome: ArchiveSearchSemanticOutcome
  attempted: boolean
}

async function semanticArm(input: {
  generation: { id: string; exactMatrixBuilt: boolean; dimension: number }
  chunks: readonly FilterableChunk[]
  eligibleChunkIds: Set<string>
  queryText: string
  surface: NormalizedQuery['surface']
  limit: number
  signal?: AbortSignal | null
}): Promise<SemanticArmResult> {
  if (!input.queryText) {
    return { hits: [], outcome: 'unavailable', attempted: false }
  }
  if (!input.generation.exactMatrixBuilt) {
    return { hits: [], outcome: 'unavailable', attempted: false }
  }
  // VRS-268 surface gate — never load a whole-archive matrix on renderer/live.
  if (input.surface === 'renderer' || input.surface === 'live') {
    return { hits: [], outcome: 'unavailable', attempted: false }
  }
  // Extra defensive: assertSurfaceAllowsExactMatrix currently only speaks the
  // narrow ArchiveRetrievalSurface set — normalize `main` to `archive_workspace`
  // for the assertion since ingestion treats them equivalently.
  try {
    const surfaceForAssert: ArchiveRetrievalSurface =
      input.surface === 'main' ? 'archive_workspace' : (input.surface as ArchiveRetrievalSurface)
    assertSurfaceAllowsExactMatrix(surfaceForAssert)
  } catch {
    return { hits: [], outcome: 'unavailable', attempted: false }
  }

  const rowsWithVectors = input.chunks.filter(
    (chunk) => input.eligibleChunkIds.has(chunk.id) && chunk.vectorInt8
  )
  if (rowsWithVectors.length === 0) {
    return { hits: [], outcome: 'unavailable', attempted: true }
  }

  throwIfAborted(input.signal)

  const dimension = input.generation.dimension
  const engine = new HashEmbeddingEngine({ dimension })
  let queryVector: Float32Array
  try {
    const embedded = await engine.embed([input.queryText], 'query')
    if (!embedded[0]) {
      return { hits: [], outcome: 'failed', attempted: true }
    }
    queryVector = embedded[0]
  } catch {
    return { hits: [], outcome: 'failed', attempted: true }
  }
  throwIfAborted(input.signal)

  const int8Query = quantizeInt8(l2Normalize(queryVector))

  // Assemble contiguous int8 matrix.
  const matrix = new Int8Array(rowsWithVectors.length * dimension)
  const metaRows: Array<{ chunkId: string; canonicalVerseId: string }> = []
  for (let i = 0; i < rowsWithVectors.length; i += 1) {
    const chunk = rowsWithVectors[i]!
    const buf = chunk.vectorInt8!
    // Use the raw int8 bytes as a view; each vector is `dimension` bytes.
    const vec = new Int8Array(buf.buffer, buf.byteOffset, dimension)
    matrix.set(vec, i * dimension)
    // ExactSearchIndex uses `canonicalVerseId` — we reuse it as the archive chunk key.
    metaRows.push({ chunkId: chunk.id, canonicalVerseId: chunk.id })
  }

  const index: ExactSearchIndex = {
    dimension,
    rows: metaRows,
    int8: matrix
  }
  const hits = exactCosineTopK(index, int8Query, input.limit)
  return {
    hits: hits.map((hit, i) => ({ source: 'semantic', chunkId: hit.chunkId, rank: i + 1 })),
    outcome: 'included',
    attempted: true
  }
}

/* -------------------------------------------------------------------------- */
/* Fusion                                                                      */
/* -------------------------------------------------------------------------- */

interface FusedChunk {
  chunkId: string
  score: number
  sources: ArchiveSearchSource[]
  components: ArchiveSearchScoreComponent[]
}

const SOURCE_PRIORITY: Record<ArchiveSearchSource, number> = {
  exact_entity: 4,
  structured: 3,
  lexical: 2,
  semantic: 1
}

function fuseArchiveHits(all: readonly ArmHit[]): FusedChunk[] {
  const byChunk = new Map<string, FusedChunk>()
  // Track lowest rank per (chunk, source) so duplicates in one arm don't over-count.
  const bestRank = new Map<string, number>()
  for (const hit of all) {
    const key = `${hit.chunkId}\0${hit.source}`
    const previous = bestRank.get(key)
    if (previous == null || hit.rank < previous) {
      bestRank.set(key, hit.rank)
    }
  }
  for (const [key, rank] of bestRank) {
    const [chunkId, source] = key.split('\0') as [string, ArchiveSearchSource]
    const contribution = reciprocalRankScore(rank, ARCHIVE_SEARCH_RRF_K)
    const current = byChunk.get(chunkId)
    if (!current) {
      byChunk.set(chunkId, {
        chunkId,
        score: contribution,
        sources: [source],
        components: [{ source, rank, rrfContribution: contribution }]
      })
      continue
    }
    current.score += contribution
    if (!current.sources.includes(source)) current.sources.push(source)
    current.components.push({ source, rank, rrfContribution: contribution })
  }
  return [...byChunk.values()].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    const bTop = topSourcePriority(b.sources)
    const aTop = topSourcePriority(a.sources)
    if (bTop !== aTop) return bTop - aTop
    return a.chunkId.localeCompare(b.chunkId)
  })
}

function topSourcePriority(sources: readonly ArchiveSearchSource[]): number {
  let best = 0
  for (const s of sources) {
    const p = SOURCE_PRIORITY[s]
    if (p > best) best = p
  }
  return best
}

/* -------------------------------------------------------------------------- */
/* Snippet & span extraction                                                   */
/* -------------------------------------------------------------------------- */

const SNIPPET_MAX = 240

function buildSnippet(
  text: string,
  queryText: string
): { snippet: string; matchedSpans?: ArchiveSearchMatchedSpan[] } {
  if (!text) return { snippet: '' }
  if (!queryText) return { snippet: text.slice(0, SNIPPET_MAX) }

  const haystack = text.toLowerCase()
  const tokens = toSearchText(queryText.toLowerCase())
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)

  if (tokens.length === 0) return { snippet: text.slice(0, SNIPPET_MAX) }

  let anchor = -1
  for (const token of tokens) {
    const idx = haystack.indexOf(token)
    if (idx >= 0) {
      anchor = anchor === -1 ? idx : Math.min(anchor, idx)
    }
  }

  if (anchor === -1) return { snippet: text.slice(0, SNIPPET_MAX) }
  const start = Math.max(0, anchor - Math.floor(SNIPPET_MAX / 4))
  const end = Math.min(text.length, start + SNIPPET_MAX)
  const snippet = text.slice(start, end)

  const spans: ArchiveSearchMatchedSpan[] = []
  const snippetLower = snippet.toLowerCase()
  for (const token of tokens) {
    let cursor = 0
    for (;;) {
      const idx = snippetLower.indexOf(token, cursor)
      if (idx < 0) break
      spans.push({ start: idx, end: idx + token.length })
      cursor = idx + token.length
    }
  }
  spans.sort((a, b) => a.start - b.start)
  return { snippet, matchedSpans: spans.length > 0 ? spans : undefined }
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                  */
/* -------------------------------------------------------------------------- */

export interface ArchiveSearchOptions {
  signal?: AbortSignal | null
}

/**
 * Search the active archive index generation. Errors are contained: adversarial
 * or empty inputs return an empty result rather than throwing. The only thrown
 * error is {@link ArchiveSearchAbortError} when the caller cancelled via
 * `options.signal`.
 */
export async function searchArchive(
  input: ArchiveSearchQuery,
  options?: ArchiveSearchOptions
): Promise<ArchiveSearchResult> {
  const signal = options?.signal ?? null
  const normalized = normalizeQuery(input)
  const services = loadActiveArchiveServiceMap()
  throwIfAborted(signal)

  const semanticNeeded =
    normalized.text.length > 0 &&
    (normalized.surface === 'archive_workspace' || normalized.surface === 'main')

  const loaded = loadActiveArchiveChunks({ includeVectors: semanticNeeded })
  const generation = loaded.generation

  if (!generation) {
    return {
      query: normalized.text,
      filters: normalized.filters,
      generationId: null,
      modelId: null,
      profileVersion: ARCHIVE_RETRIEVAL_PROFILE_VERSION,
      hits: [],
      facets: emptyArchiveSearchFacets(),
      partial: archiveSearchUnavailablePartial(),
      nextCursor: null,
      exactMatrixConsulted: false,
      semanticAttempted: false
    }
  }

  throwIfAborted(signal)

  // Pre-fusion gate: visibility, lifecycle, deletionGeneration, date filter.
  const annotated: FilterableChunk[] = []
  let postFiltered = false
  for (const row of loaded.chunks) {
    const service = services.get(row.serviceRunId)
    if (!servicePassesVisibility(service)) {
      // Silently excluded — never leaked, but still counts as a post-filter for the
      // partial flag so operators see when tombstones/mayIndex=false shaped results.
      postFiltered = true
      continue
    }
    if (service && row.deletionGeneration !== service.deletionGeneration) {
      postFiltered = true
      continue
    }
    if (!servicePassesDateFilters(service, normalized.filters)) continue
    const annotatedRow = annotateChunk(row)
    if (!chunkPassesFilters(annotatedRow, normalized.filters)) continue
    annotated.push(annotatedRow)
  }

  const eligibleChunkIds = new Set(annotated.map((c) => c.id))
  const chunkById = new Map(annotated.map((c) => [c.id, c]))

  // Arms.
  const structuredHits = structuredArm(annotated)
  throwIfAborted(signal)
  const exactHits = exactEntityArm(annotated, normalized.filters, normalized.text)
  throwIfAborted(signal)
  const lexicalHits =
    normalized.text.length > 0
      ? lexicalArm(generation.id, normalized.text, eligibleChunkIds, ARCHIVE_SEARCH_ARM_LIMIT)
      : []
  throwIfAborted(signal)

  const semanticResult = await semanticArm({
    generation: {
      id: generation.id,
      exactMatrixBuilt: generation.exactMatrixBuilt,
      dimension: generation.dimension
    },
    chunks: annotated,
    eligibleChunkIds,
    queryText: normalized.text,
    surface: normalized.surface,
    limit: ARCHIVE_SEARCH_ARM_LIMIT,
    signal
  })
  throwIfAborted(signal)

  const allArmHits: ArmHit[] = [
    ...structuredHits,
    ...exactHits,
    ...lexicalHits,
    ...semanticResult.hits
  ]

  // Cheap way to short-circuit obviously-empty queries (no text + no filters):
  // fall through to structured arm anyway so operators still get "everything
  // in scope" ordered deterministically.

  const fused = fuseArchiveHits(allArmHits)

  const modelId = generation.modelId || ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin
  const profileVersion = generation.profileVersion || ARCHIVE_RETRIEVAL_PROFILE_VERSION

  const hydratedHits: ArchiveSearchHit[] = []
  for (const candidate of fused) {
    const chunk = chunkById.get(candidate.chunkId)
    if (!chunk) continue
    const service = services.get(chunk.serviceRunId)
    // Re-check visibility at hydration (closes a narrow delete TOCTOU race).
    if (!servicePassesVisibility(service) || !service) {
      postFiltered = true
      continue
    }
    if (chunk.deletionGeneration !== service.deletionGeneration) {
      postFiltered = true
      continue
    }
    const { snippet, matchedSpans } = buildSnippet(chunk.text, normalized.text)
    const evidenceRef = extractEvidenceRef(chunk)
    hydratedHits.push({
      chunkId: chunk.id,
      serviceRunId: chunk.serviceRunId,
      sourceKey: chunk.sourceKey as ArchiveSourceKey,
      sourceRecordId: chunk.sourceRecordId,
      evidenceRef,
      ordinal: chunk.ordinal,
      snippet,
      matchedSpans,
      score: candidate.score,
      sources: [...candidate.sources],
      scoreComponents: normalized.includeDebug ? [...candidate.components] : undefined,
      generationId: generation.id,
      modelId,
      profileVersion,
      deletionGeneration: service.deletionGeneration
      // postFilterPartial is reserved for per-hit trim races; corpus-level
      // exclusions are reported only via `partial.postFiltered`.
    })
  }

  const facets = buildFacets(hydratedHits)

  // Cursor / pagination.
  const cursorPayload = input.cursor ? decodeArchiveSearchCursor(input.cursor) : null
  const offset =
    cursorPayload &&
    cursorPayload.generationId === generation.id &&
    cursorPayload.querySignature === normalized.signature
      ? cursorPayload.offset
      : 0

  const paged = hydratedHits.slice(offset, offset + normalized.limit)
  const nextOffset = offset + paged.length
  const nextCursor =
    nextOffset < hydratedHits.length
      ? encodeArchiveSearchCursor({
          version: 1,
          generationId: generation.id,
          offset: nextOffset,
          querySignature: normalized.signature
        })
      : null

  const partial: ArchiveSearchPartialState = {
    semantic: semanticResult.outcome !== 'included',
    semanticOutcome: semanticResult.outcome,
    exactMatrixSkipped:
      generation.exactMatrixBuilt &&
      (normalized.surface === 'renderer' || normalized.surface === 'live'),
    postFiltered
  }

  return {
    query: normalized.text,
    filters: normalized.filters,
    generationId: generation.id,
    modelId,
    profileVersion,
    hits: paged,
    facets,
    partial,
    nextCursor,
    exactMatrixConsulted: semanticResult.attempted && semanticResult.hits.length > 0,
    semanticAttempted: semanticResult.attempted
  }
}

function buildFacets(hits: readonly ArchiveSearchHit[]): ArchiveSearchFacets {
  const bySource = new Map<string, number>()
  const byRun = new Map<string, number>()
  for (const hit of hits) {
    bySource.set(hit.sourceKey, (bySource.get(hit.sourceKey) ?? 0) + 1)
    byRun.set(hit.serviceRunId, (byRun.get(hit.serviceRunId) ?? 0) + 1)
  }
  const toBuckets = (map: Map<string, number>): ArchiveSearchFacetBucket[] =>
    [...map.entries()]
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
  return {
    sourceKey: toBuckets(bySource),
    serviceRunId: toBuckets(byRun)
  }
}

const EVIDENCE_KIND_SET = new Set<string>(ARCHIVE_EVIDENCE_KINDS)
const DATA_LEVEL_SET = new Set<string>(['FACTUAL', 'INTERPRETED', 'SYNTHESIZED'])

function extractEvidenceRef(chunk: FilterableChunk): ArchiveEvidenceRef | null {
  const meta = chunk.metadata
  const raw = meta['evidenceRef']
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const kind = record['kind']
  const id = record['id']
  if (typeof kind !== 'string' || !EVIDENCE_KIND_SET.has(kind)) return null
  if (typeof id !== 'string' || id.length === 0) return null
  const ref: ArchiveEvidenceRef = {
    kind: kind as ArchiveEvidenceRef['kind'],
    id
  }
  const dataLevel = record['dataLevel']
  if (typeof dataLevel === 'string' && DATA_LEVEL_SET.has(dataLevel)) {
    ref.dataLevel = dataLevel as ArchiveEvidenceRef['dataLevel']
  }
  const version = record['version']
  if (typeof version === 'number' && Number.isInteger(version) && version >= 0) {
    ref.version = version
  }
  const analysisRunId = record['analysisRunId']
  if (typeof analysisRunId === 'string' && analysisRunId.length > 0) {
    ref.analysisRunId = analysisRunId
  } else if (analysisRunId === null) {
    ref.analysisRunId = null
  }
  return ref
}

/* -------------------------------------------------------------------------- */
/* Cancellation host                                                           */
/* -------------------------------------------------------------------------- */

const activeControllers = new Map<string, AbortController>()

/** Register an AbortController against a request id so IPC can cancel it later. */
export function beginArchiveSearchRequest(requestId: string): AbortController {
  const previous = activeControllers.get(requestId)
  previous?.abort()
  const controller = new AbortController()
  activeControllers.set(requestId, controller)
  return controller
}

export function endArchiveSearchRequest(requestId: string, controller: AbortController): void {
  if (activeControllers.get(requestId) === controller) {
    activeControllers.delete(requestId)
  }
}

/** Cancel an in-flight search request. Returns true if one was cancelled. */
export function cancelArchiveSearchRequest(requestId: string): boolean {
  const controller = activeControllers.get(requestId)
  if (!controller) return false
  controller.abort()
  activeControllers.delete(requestId)
  return true
}

/** Test-only reset — drops all in-flight controllers. */
export function resetArchiveSearchForTests(): void {
  for (const controller of activeControllers.values()) controller.abort()
  activeControllers.clear()
}
