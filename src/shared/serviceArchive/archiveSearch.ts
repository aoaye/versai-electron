/**
 * Cross-service archive search contracts (VRS-270).
 *
 * Search results are evidence-linked hits with score components. They are NOT
 * generated answers — every hit resolves to retained Epic 38 evidence. Structured
 * filters, exact entity/reference matches, lexical FTS, and (when the bounded
 * exact matrix is built and the surface allows) semantic hits are fused with
 * deterministic RRF math (rrfK = 60). The exact-entity arm takes precedence on
 * ties so scripture/song/date matches are not displaced by semantic near-misses.
 */

import { z } from 'zod'
import { ARCHIVE_SOURCE_KEYS, type ArchiveSourceKey } from './ingestTypes'
import { ARCHIVE_EVIDENCE_KINDS, type ArchiveEvidenceRef } from './types'

/** Ordered set of search source arms fused into the final score. */
export const ARCHIVE_SEARCH_SOURCES = ['structured', 'exact_entity', 'lexical', 'semantic'] as const
export type ArchiveSearchSource = (typeof ARCHIVE_SEARCH_SOURCES)[number]

/** Same fusion K as scripture retrieval (VRS-127); do not fork. */
export const ARCHIVE_SEARCH_RRF_K = 60 as const

/** Query text hard cap, mirrors scripture retrieval query bound. */
export const ARCHIVE_SEARCH_MAX_QUERY_LEN = 2048 as const

/** Hit-list hard cap. Callers may still ask for less. */
export const ARCHIVE_SEARCH_MAX_LIMIT = 50 as const

/** Default limit when caller does not specify. */
export const ARCHIVE_SEARCH_DEFAULT_LIMIT = 20 as const

/**
 * Per-source retrieval fan-out — how many hits each arm may produce before fusion.
 * Kept bounded to avoid unbounded work on large archives.
 */
export const ARCHIVE_SEARCH_ARM_LIMIT = 50 as const

/**
 * Semantic outcomes are shared with scripture retrieval vocabulary so operator
 * telemetry can be unified. `stale` covers the case where the exact matrix was
 * dropped mid-query (deletionGeneration mismatch).
 */
export const ARCHIVE_SEARCH_SEMANTIC_OUTCOMES = [
  'included',
  'unavailable',
  'building',
  'timed_out',
  'failed',
  'incompatible',
  'corrupt',
  'stale'
] as const
export type ArchiveSearchSemanticOutcome = (typeof ARCHIVE_SEARCH_SEMANTIC_OUTCOMES)[number]

/**
 * Structured filter surface. Fields are AND-ed together. Empty arrays are
 * treated as "no constraint" so callers can build queries defensively.
 */
export interface ArchiveSearchFilters {
  /** Restrict to specific archived service runs (Epic 38 SoT ids). */
  serviceRunIds?: readonly string[]
  /** Restrict to specific archive source keys (transcript/topics/etc.). */
  sourceKeys?: readonly ArchiveSourceKey[]
  /** service_runs.startedAt ISO timestamp lower bound (inclusive). */
  dateFrom?: string | null
  /** service_runs.startedAt ISO timestamp upper bound (inclusive). */
  dateTo?: string | null
  /**
   * Canonical scripture ids to match against chunk metadata (VRS-127 canonical
   * verse ids). Any chunk whose metadata records any of these ids matches.
   */
  scriptureCanonicalIds?: readonly string[]
  /** Song resource ids to match against chunk metadata. */
  songResourceIds?: readonly string[]
  /** Topic taxonomy ids to match against chunk metadata. */
  topicIds?: readonly string[]
  /** Participant/person ids (Epic 45 stub — soft no-op today). */
  participantIds?: readonly string[]
}

export interface ArchiveSearchQuery {
  /** Free-text query. Empty string is allowed when filters alone are used. */
  text?: string
  filters?: ArchiveSearchFilters
  limit?: number
  /** Opaque cursor from a previous {@link ArchiveSearchResult.nextCursor}. */
  cursor?: string | null
  /**
   * Retrieval surface. Only `archive_workspace` / `main` may activate the
   * bounded exact matrix. `renderer` / `live` fall back to lexical only.
   */
  surface?: 'archive_workspace' | 'main' | 'renderer' | 'live'
  /** When true, include per-source RRF debug components on hits (heavier). */
  includeDebug?: boolean
}

/** Character span in the hit snippet that matched the query — 0-based, half-open. */
export interface ArchiveSearchMatchedSpan {
  start: number
  end: number
}

/** Per-source RRF contribution recorded on each hit (evidence for score claims). */
export interface ArchiveSearchScoreComponent {
  source: ArchiveSearchSource
  /** 1-based rank produced by the arm before fusion. */
  rank: number
  /** `1 / (rrfK + rank)` — the additive share this arm contributed to the fused score. */
  rrfContribution: number
}

/**
 * An archive hit. Every field is resolvable back to Epic 38 evidence — hits
 * carry ids, not model prose.
 */
export interface ArchiveSearchHit {
  chunkId: string
  serviceRunId: string
  sourceKey: ArchiveSourceKey
  sourceRecordId: string
  /**
   * The typed evidence ref this chunk was projected from (transcript segment,
   * service event, version root, …). Omitted only when the chunk was projected
   * from a raw source without a strongly-typed refs table yet — never invented.
   */
  evidenceRef?: ArchiveEvidenceRef | null
  /** Ordinal within the source record — kept for stable cursor ordering. */
  ordinal: number
  /** Trimmed content window from the chunk. Never model prose. */
  snippet: string
  /** Character spans in {@link snippet} matched by the query. Optional. */
  matchedSpans?: readonly ArchiveSearchMatchedSpan[]
  /** Fused RRF score. Higher is better. Not a probability. */
  score: number
  /** Sources that contributed to the score. */
  sources: readonly ArchiveSearchSource[]
  /** Per-source score contributions when {@link ArchiveSearchQuery.includeDebug}. */
  scoreComponents?: readonly ArchiveSearchScoreComponent[]
  /** Active index generation id at query time. */
  generationId: string
  /** Model id pinned on the active generation. */
  modelId: string
  /** Retrieval profile version (VRS-268). */
  profileVersion: string
  /** deletionGeneration recorded on the archived service at query time. */
  deletionGeneration: number
  /**
   * True when this hit was trimmed by a post-filter after fusion (e.g. the
   * archived service was tombstoned during the query). Callers may hide these.
   */
  postFilterPartial?: boolean
}

/** Faceted counts across the pre-pagination hit set. */
export interface ArchiveSearchFacetBucket {
  key: string
  count: number
}

export interface ArchiveSearchFacets {
  sourceKey: readonly ArchiveSearchFacetBucket[]
  serviceRunId: readonly ArchiveSearchFacetBucket[]
}

export interface ArchiveSearchPartialState {
  /** True when semantic hits were omitted from fusion. */
  semantic: boolean
  semanticOutcome: ArchiveSearchSemanticOutcome
  /** True when the exact matrix could have been used but was not (surface / policy). */
  exactMatrixSkipped: boolean
  /** True when at least one hit was dropped by a post-filter (deletion race). */
  postFiltered: boolean
}

export interface ArchiveSearchResult {
  query: string
  filters: ArchiveSearchFilters
  /** Active generation id at query time. `null` when no active generation exists. */
  generationId: string | null
  /** Model id pinned on the active generation. `null` when none. */
  modelId: string | null
  profileVersion: string
  hits: readonly ArchiveSearchHit[]
  facets: ArchiveSearchFacets
  partial: ArchiveSearchPartialState
  /** Opaque cursor for the next page. `null` when there is no next page. */
  nextCursor: string | null
  /** True when the exact bounded matrix was consulted for this query. */
  exactMatrixConsulted: boolean
  /** True when the semantic arm was attempted (regardless of outcome). */
  semanticAttempted: boolean
}

/* ------------------------------------------------------------------------- */
/* Zod schemas                                                                */
/* ------------------------------------------------------------------------- */

export const archiveSearchSourceSchema = z.enum(ARCHIVE_SEARCH_SOURCES)

const isoLikeString = z.string().min(1).max(64)

export const archiveSearchFiltersSchema: z.ZodType<ArchiveSearchFilters> = z
  .object({
    serviceRunIds: z.array(z.string().min(1).max(128)).max(64).optional(),
    sourceKeys: z.array(z.enum(ARCHIVE_SOURCE_KEYS)).max(ARCHIVE_SOURCE_KEYS.length).optional(),
    dateFrom: isoLikeString.nullable().optional(),
    dateTo: isoLikeString.nullable().optional(),
    scriptureCanonicalIds: z.array(z.string().min(1).max(64)).max(128).optional(),
    songResourceIds: z.array(z.string().min(1).max(128)).max(64).optional(),
    topicIds: z.array(z.string().min(1).max(128)).max(64).optional(),
    participantIds: z.array(z.string().min(1).max(128)).max(64).optional()
  })
  .strict()

export const archiveSearchQuerySchema: z.ZodType<ArchiveSearchQuery> = z
  .object({
    text: z.string().max(ARCHIVE_SEARCH_MAX_QUERY_LEN).optional(),
    filters: archiveSearchFiltersSchema.optional(),
    limit: z.number().int().positive().max(ARCHIVE_SEARCH_MAX_LIMIT).optional(),
    cursor: z.string().min(1).max(2048).nullable().optional(),
    surface: z.enum(['archive_workspace', 'main', 'renderer', 'live']).optional(),
    includeDebug: z.boolean().optional()
  })
  .strict()

const matchedSpanSchema: z.ZodType<ArchiveSearchMatchedSpan> = z
  .object({
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative()
  })
  .strict()

const scoreComponentSchema: z.ZodType<ArchiveSearchScoreComponent> = z
  .object({
    source: archiveSearchSourceSchema,
    rank: z.number().int().positive(),
    rrfContribution: z.number()
  })
  .strict()

const evidenceRefSchema = z
  .object({
    kind: z.enum(ARCHIVE_EVIDENCE_KINDS),
    id: z.string().min(1),
    dataLevel: z.enum(['FACTUAL', 'INTERPRETED', 'SYNTHESIZED']).optional(),
    version: z.number().int().nonnegative().optional(),
    analysisRunId: z.string().min(1).nullable().optional()
  })
  .strict()

export const archiveSearchHitSchema: z.ZodType<ArchiveSearchHit> = z
  .object({
    chunkId: z.string().min(1),
    serviceRunId: z.string().min(1),
    sourceKey: z.enum(ARCHIVE_SOURCE_KEYS),
    sourceRecordId: z.string().min(1),
    evidenceRef: evidenceRefSchema.nullable().optional(),
    ordinal: z.number().int().nonnegative(),
    snippet: z.string(),
    matchedSpans: z.array(matchedSpanSchema).optional(),
    score: z.number(),
    sources: z.array(archiveSearchSourceSchema),
    scoreComponents: z.array(scoreComponentSchema).optional(),
    generationId: z.string().min(1),
    modelId: z.string().min(1),
    profileVersion: z.string().min(1),
    deletionGeneration: z.number().int().nonnegative(),
    postFilterPartial: z.boolean().optional()
  })
  .strict()

const facetBucketSchema: z.ZodType<ArchiveSearchFacetBucket> = z
  .object({
    key: z.string().min(1),
    count: z.number().int().nonnegative()
  })
  .strict()

export const archiveSearchFacetsSchema: z.ZodType<ArchiveSearchFacets> = z
  .object({
    sourceKey: z.array(facetBucketSchema),
    serviceRunId: z.array(facetBucketSchema)
  })
  .strict()

export const archiveSearchPartialStateSchema: z.ZodType<ArchiveSearchPartialState> = z
  .object({
    semantic: z.boolean(),
    semanticOutcome: z.enum(ARCHIVE_SEARCH_SEMANTIC_OUTCOMES),
    exactMatrixSkipped: z.boolean(),
    postFiltered: z.boolean()
  })
  .strict()

export const archiveSearchResultSchema: z.ZodType<ArchiveSearchResult> = z
  .object({
    query: z.string(),
    filters: archiveSearchFiltersSchema,
    generationId: z.string().min(1).nullable(),
    modelId: z.string().min(1).nullable(),
    profileVersion: z.string().min(1),
    hits: z.array(archiveSearchHitSchema),
    facets: archiveSearchFacetsSchema,
    partial: archiveSearchPartialStateSchema,
    nextCursor: z.string().min(1).nullable(),
    exactMatrixConsulted: z.boolean(),
    semanticAttempted: z.boolean()
  })
  .strict()

/* ------------------------------------------------------------------------- */
/* Cursor helpers                                                             */
/* ------------------------------------------------------------------------- */

/** Cursor payload — kept small so a base64 blob fits comfortably in IPC. */
export interface ArchiveSearchCursorPayload {
  version: 1
  generationId: string
  /** 0-based offset into the fused hit list. */
  offset: number
  /** SHA-hash of the query+filters shape so cursors reject cross-query reuse. */
  querySignature: string
}

export function encodeArchiveSearchCursor(payload: ArchiveSearchCursorPayload): string {
  const json = JSON.stringify(payload)
  return Buffer.from(json, 'utf8').toString('base64url')
}

export function decodeArchiveSearchCursor(cursor: string): ArchiveSearchCursorPayload | null {
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8')
    const raw = JSON.parse(json)
    if (
      raw &&
      typeof raw === 'object' &&
      raw.version === 1 &&
      typeof raw.generationId === 'string' &&
      typeof raw.offset === 'number' &&
      Number.isInteger(raw.offset) &&
      raw.offset >= 0 &&
      typeof raw.querySignature === 'string'
    ) {
      return raw as ArchiveSearchCursorPayload
    }
    return null
  } catch {
    return null
  }
}

/**
 * Deterministic signature of the query + filters so a cursor issued for one
 * query cannot be replayed against a different one.
 */
export function archiveSearchQuerySignature(input: {
  text: string
  filters: ArchiveSearchFilters
}): string {
  const canonical = {
    text: input.text,
    filters: {
      serviceRunIds: [...(input.filters.serviceRunIds ?? [])].sort(),
      sourceKeys: [...(input.filters.sourceKeys ?? [])].sort(),
      dateFrom: input.filters.dateFrom ?? null,
      dateTo: input.filters.dateTo ?? null,
      scriptureCanonicalIds: [...(input.filters.scriptureCanonicalIds ?? [])].sort(),
      songResourceIds: [...(input.filters.songResourceIds ?? [])].sort(),
      topicIds: [...(input.filters.topicIds ?? [])].sort(),
      participantIds: [...(input.filters.participantIds ?? [])].sort()
    }
  }
  const json = JSON.stringify(canonical)
  // Small hash — enough entropy to detect cross-query replay without SHA overhead.
  let h1 = 0x811c9dc5
  let h2 = 0x1b873593
  for (let i = 0; i < json.length; i += 1) {
    const c = json.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul((h2 + c) | 0, 0xc2b2ae35) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

/** Empty facet result for the no-hits path. */
export function emptyArchiveSearchFacets(): ArchiveSearchFacets {
  return { sourceKey: [], serviceRunId: [] }
}

/** Convenience state for the "no active generation" branch. */
export function archiveSearchUnavailablePartial(): ArchiveSearchPartialState {
  return {
    semantic: true,
    semanticOutcome: 'unavailable',
    exactMatrixSkipped: true,
    postFiltered: false
  }
}
