import { getSqlite } from '../../db/db'
import { getCanonicalVerse } from '../../db/repositories/canonRepository'
import { parseScriptureReferenceQuery } from '../referenceParserService'
import { getIndexService, getModelManager } from '../modelManagerDriver'
import { l2Normalize, quantizeInt8 } from '../../shared/retrieval/quantize'
import { maybeTruncate } from './embeddingEngine'
import {
  buildFusionDebug,
  expandAdjacentCandidates,
  fuseSourceHits,
  sourceHitsFromCanonicalIds,
  type SourceHit
} from '../../shared/retrieval/fusion'
import { getLexicalSearchEngine } from './lexicalSearchEngine'
import {
  profileForSurface,
  type RetrievalProfile,
  type RetrievalSearchResult,
  type RetrievalSurface
} from '../../shared/retrieval/retrievalProfile'

export interface RetrievalSearchOptions {
  query: string
  /**
   * Lexical search corpus (VRS-133). Prefer this over `translationIds`.
   * Semantic search remains pivot-only regardless of this list.
   */
  searchTranslationIds?: readonly string[]
  /** @deprecated Alias for `searchTranslationIds` — kept for older callers. */
  translationIds?: readonly string[]
  /** Display translation for hydrate (documented on the contract; engine does not hydrate). */
  displayTranslationId?: string | null
  languageTag?: string | null
  surface?: RetrievalSurface
  limit?: number
  semanticK?: number
  includeFusionDebug?: boolean
}

export interface RetrievalEngineDeps {
  profileFor: (surface: RetrievalSurface) => RetrievalProfile
  parse: typeof parseScriptureReferenceQuery
  lexicalSearch: (query: string, translationIds: readonly string[], limit: number) => SourceHit[]
  /** `null` means the vector index is unavailable. */
  semanticSearch: (query: string, k: number) => Promise<SourceHit[] | null>
  getOrdinal: (canonicalVerseId: string) => number | null
}

function lexicalToSourceHits(
  query: string,
  translationIds: readonly string[],
  limit: number
): SourceHit[] {
  const hits = getLexicalSearchEngine().search(query, translationIds, limit)
  const byTranslation = new Map<string, typeof hits>()
  for (const hit of hits) {
    const list = byTranslation.get(hit.translationId) ?? []
    list.push(hit)
    byTranslation.set(hit.translationId, list)
  }
  const out: SourceHit[] = []
  for (const [translationId, list] of byTranslation) {
    list.sort((a, b) => a.rank - b.rank)
    list.forEach((hit, index) => {
      out.push({
        source: 'lexical',
        canonicalVerseId: hit.canonicalVerseId,
        rank: index + 1,
        chunkId: hit.chunkId,
        translationId
      })
    })
  }
  return out
}

export function mapSemanticHitsToVerses(
  textIds: readonly string[]
): Array<{ canonicalTextId: string; canonicalVerseId: string; chunkId: string }> {
  if (textIds.length === 0) return []
  const sqlite = getSqlite()
  const placeholders = textIds.map(() => '?').join(', ')
  const rows = sqlite
    .prepare(
      `SELECT canonical_text_id AS canonicalTextId,
              id AS chunkId,
              start_verse_id AS startVerseId,
              end_verse_id AS endVerseId
       FROM chunks
       WHERE canonical_text_id IN (${placeholders})`
    )
    .all(...textIds) as Array<{
    canonicalTextId: string
    chunkId: string
    startVerseId: string
    endVerseId: string
  }>

  const mapped: Array<{ canonicalTextId: string; canonicalVerseId: string; chunkId: string }> = []
  for (const row of rows) {
    mapped.push({
      canonicalTextId: row.canonicalTextId,
      canonicalVerseId: row.startVerseId,
      chunkId: row.chunkId
    })
    if (row.endVerseId && row.endVerseId !== row.startVerseId) {
      mapped.push({
        canonicalTextId: row.canonicalTextId,
        canonicalVerseId: row.endVerseId,
        chunkId: row.chunkId
      })
    }
  }
  return mapped
}

async function semanticToSourceHits(query: string, k: number): Promise<SourceHit[] | null> {
  const manager = await getModelManager()
  const service = await getIndexService()
  if (!service.getActive()) {
    return null
  }
  const embedded = await manager.embedWithActive([query], 'query')
  const vector = embedded.vectors[0]
  if (!vector) return []
  const record = service.getActiveRecord()
  const dimension = record?.indexKey.dimension ?? vector.length
  const int8 = quantizeInt8(l2Normalize(maybeTruncate(vector, dimension)))
  const hits = service.search(int8, k)
  const mapped = mapSemanticHitsToVerses(hits.map((hit) => hit.canonicalTextId))
  const byText = new Map(hits.map((hit, index) => [hit.canonicalTextId, index + 1] as const))
  return mapped.map((row) => ({
    source: 'semantic' as const,
    canonicalVerseId: row.canonicalVerseId,
    rank: byText.get(row.canonicalTextId) ?? mapped.length,
    chunkId: row.chunkId
  }))
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  const guarded = promise.then(
    (value) => ({ kind: 'ok' as const, value }),
    () => ({ kind: 'err' as const, value: undefined as T | undefined })
  )

  if (ms <= 0) {
    const result = await guarded
    return result.kind === 'ok' ? result.value : undefined
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const raced = await Promise.race([
      guarded,
      new Promise<{ kind: 'timeout' }>((resolve) => {
        timer = setTimeout(() => resolve({ kind: 'timeout' }), ms)
      })
    ])
    if (raced.kind === 'timeout') return undefined
    return raced.kind === 'ok' ? raced.value : undefined
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export interface RetrievalEngine {
  search(options: RetrievalSearchOptions): Promise<RetrievalSearchResult>
}

export function createRetrievalEngine(deps: RetrievalEngineDeps): RetrievalEngine {
  return {
    async search(options: RetrievalSearchOptions): Promise<RetrievalSearchResult> {
      const query = options.query.trim()
      const surface = options.surface ?? 'manual'
      const profile = deps.profileFor(surface)
      const translationIds =
        (options.searchTranslationIds && options.searchTranslationIds.length > 0
          ? options.searchTranslationIds
          : null) ??
        (options.translationIds && options.translationIds.length > 0
          ? options.translationIds
          : null) ??
        profile.defaultTranslationIds
      const limit = options.limit && options.limit > 0 ? Math.min(options.limit, 50) : profile.limit
      const semanticK =
        options.semanticK && options.semanticK > 0
          ? Math.min(options.semanticK, 50)
          : profile.semanticK

      if (!query) {
        return {
          query: options.query,
          profileVersion: profile.version,
          surface,
          candidates: [],
          partial: { semantic: false }
        }
      }

      const parsed = deps.parse(query, options.languageTag, 'auto')
      const referenceHits =
        parsed.ok && parsed.value.canonicalIds.length > 0
          ? sourceHitsFromCanonicalIds('reference', parsed.value.canonicalIds)
          : []

      const lexicalHits = deps.lexicalSearch(query, translationIds, profile.lexicalLimit)

      let semanticHits: SourceHit[] = []
      let semanticPartial = false
      const semanticResult = await withTimeout(
        deps.semanticSearch(query, semanticK),
        profile.semanticTimeoutMs
      )
      if (semanticResult === undefined || semanticResult === null) {
        semanticPartial = true
      } else {
        semanticHits = semanticResult
      }

      const fused = fuseSourceHits(
        [...referenceHits, ...lexicalHits, ...semanticHits],
        profile.rrfK,
        {
          agreementCap: profile.agreementCap
        }
      )
      const expanded = expandAdjacentCandidates(
        fused,
        deps.getOrdinal,
        profile.spanWindow,
        profile.maxSpanVerses
      )

      const allHits = [...referenceHits, ...lexicalHits, ...semanticHits]
      const fusionDebug = options.includeFusionDebug
        ? buildFusionDebug(allHits, profile.rrfK, { agreementCap: profile.agreementCap })
        : undefined

      return {
        query,
        profileVersion: profile.version,
        surface,
        candidates: expanded.slice(0, limit),
        partial: { semantic: semanticPartial },
        ...(fusionDebug ? { fusionDebug } : {})
      }
    }
  }
}

function productionDeps(): RetrievalEngineDeps {
  return {
    profileFor: profileForSurface,
    parse: parseScriptureReferenceQuery,
    lexicalSearch: lexicalToSourceHits,
    semanticSearch: semanticToSourceHits,
    getOrdinal: (id) => getCanonicalVerse(id)?.ordinal ?? null
  }
}

let engine: RetrievalEngine | null = null

export function getRetrievalEngine(): RetrievalEngine {
  if (!engine) {
    engine = createRetrievalEngine(productionDeps())
  }
  return engine
}

export function resetRetrievalEngineForTests(): void {
  engine = null
}
