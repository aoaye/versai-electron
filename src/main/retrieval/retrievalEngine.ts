import { formatCanonicalVerseId } from '../../shared/retrieval/canonicalRef'
import {
  incidentalShortVerseIds,
  inspectLiveWording,
  scoreLiveCandidateOverlap
} from './liveQueryEvidence'
import { getSqlite } from '../../db/db'
import { getCanonicalVerse } from '../../db/repositories/canonRepository'
import {
  searchSongs as searchSongsRepo,
  type SongWithTags
} from '../../db/repositories/songRepository'
import {
  parseEmbeddedScriptureReferences,
  parseScriptureReferenceQuery
} from '../referenceParserService'
import { getIndexService, getModelManager } from '../modelManagerDriver'
import { INT8_QUANT_SCALE, l2Normalize, quantizeInt8 } from '../../shared/retrieval/quantize'
import type { VectorIndexHit } from './vectorIndex'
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
  emptySemanticPartial,
  profileForSurface,
  type RetrievalProfile,
  type RetrievalSearchResult,
  type RetrievalSurface
} from '../../shared/retrieval/retrievalProfile'
import type { SemanticOutcome, SemanticReadiness } from '../../shared/retrieval/semanticReadiness'
import { readinessToOutcome } from '../../shared/retrieval/semanticReadiness'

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
  /** Cancel older queued live embedding work with the same key (VRS-323). */
  supersedeKey?: string
  signal?: AbortSignal
  nearbyVerse?: string
}

export interface RetrievalEngineDeps {
  inspectLiveWording?: typeof inspectLiveWording
  incidentalShortVerseIds?: typeof incidentalShortVerseIds
  scoreLiveCandidateOverlap?: typeof scoreLiveCandidateOverlap
  profileFor: (surface: RetrievalSurface) => RetrievalProfile
  parse: typeof parseScriptureReferenceQuery
  parseEmbedded?: typeof parseEmbeddedScriptureReferences
  lexicalSearch: (query: string, translationIds: readonly string[], limit: number) => SourceHit[]
  /**
   * Semantic search attempt.
   * - `null` → index unavailable
   * - throws → failed
   * - `SourceHit[]` → included (may be empty)
   */
  semanticSearch: (
    query: string,
    k: number,
    options?: { supersedeKey?: string; signal?: AbortSignal; longLiveQuery?: boolean }
  ) => Promise<SourceHit[] | null>
  getOrdinal: (canonicalVerseId: string) => number | null
  /** Optional preflight — when not ready, skip the semantic wait (VRS-316). */
  getSemanticReadiness?: () => SemanticReadiness | Promise<SemanticReadiness>
  searchSongs?: (query: string, limit?: number) => Promise<SongWithTags[]>
}

type SemanticRaceResult =
  | { kind: 'ok'; hits: SourceHit[] }
  | { kind: 'unavailable' }
  | { kind: 'timeout' }
  | { kind: 'error' }

async function raceSemanticSearch(
  promise: Promise<SourceHit[] | null>,
  ms: number
): Promise<SemanticRaceResult> {
  const guarded = promise.then(
    (value) =>
      value === null ? ({ kind: 'unavailable' } as const) : ({ kind: 'ok', hits: value } as const),
    () => ({ kind: 'error' }) as const
  )

  if (ms <= 0) {
    return guarded
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const raced = await Promise.race([
      guarded,
      new Promise<{ kind: 'timeout' }>((resolve) => {
        timer = setTimeout(() => resolve({ kind: 'timeout' }), ms)
      })
    ])
    return raced
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Already sorted best first. Equal evidence shares rank (1, 1, 3) in either direction. */
export function competitionRanks(scores: readonly number[]): number[] {
  let rank = 0
  return scores.map((score, index) => {
    if (index === 0 || score !== scores[index - 1]) rank = index + 1
    return rank
  })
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
    const ranks = competitionRanks(list.map((hit) => hit.rank))
    list.forEach((hit, index) => {
      out.push({
        source: 'lexical',
        canonicalVerseId: hit.canonicalVerseId,
        rank: ranks[index]!,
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
  const matchedIds = new Set<string>()
  for (const row of rows) {
    matchedIds.add(row.canonicalTextId)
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

  // Fallback for precomputed VRSI matrices keyed directly by canonical_verses.id
  // (used when WEB has not been imported into chunks yet).
  const unmatched = textIds.filter((id) => !matchedIds.has(id))
  if (unmatched.length > 0) {
    const fallbackPlaceholders = unmatched.map(() => '?').join(', ')
    const canonicalRows = sqlite
      .prepare(`SELECT id FROM canonical_verses WHERE id IN (${fallbackPlaceholders})`)
      .all(...unmatched) as Array<{ id: string }>
    for (const row of canonicalRows) {
      mapped.push({
        canonicalTextId: row.id,
        canonicalVerseId: row.id,
        chunkId: row.id
      })
    }
  }
  return mapped
}

/** Local calibration uses measured WEB matrices and query encoders (VRS-342, VRS-469). */
export function calibratedSemanticHits(
  hits: VectorIndexHit[],
  modelId: string,
  matrixSha256?: string,
  longLiveQuery = false
): VectorIndexHit[] {
  const isCalibratedBge =
    modelId === 'balanced-bge-small-en' &&
    matrixSha256 === 'caa81676ddd94f6d473f76725d4f0230f33a2649f4d2ce35156984fc2516073e'
  const isCalibratedArctic =
    modelId === 'balanced-arctic-embed-s' &&
    matrixSha256 === 'f7559d90bb404e12701156e48ec55d04d66ff5fdb6d5d337e70cd3dd4c180b55'
  if (!isCalibratedBge && !isCalibratedArctic) return hits
  // The index scores unit vectors quantized at 127 per axis. The replay report
  // records the measured separation and the independent transfer cases.
  const floor = longLiveQuery ? 0.69 : 0.65
  return hits.filter((hit) => hit.score >= floor * INT8_QUANT_SCALE ** 2)
}

async function semanticToSourceHits(
  query: string,
  k: number,
  options?: { supersedeKey?: string; signal?: AbortSignal; longLiveQuery?: boolean }
): Promise<SourceHit[] | null> {
  const manager = await getModelManager()
  const service = await getIndexService()
  if (!service.getActive()) {
    return null
  }
  const embedded = await manager.embedWithActive([query], 'query', {
    supersedeKey: options?.supersedeKey,
    signal: options?.signal
  })
  const vector = embedded.vectors[0]
  if (!vector) return []
  const record = service.getActiveRecord()
  if (record && embedded.modelId !== record.indexKey.modelId) {
    return null
  }
  const dimension = record?.indexKey.dimension ?? vector.length
  const int8 = quantizeInt8(l2Normalize(maybeTruncate(vector, dimension)))
  const hits = calibratedSemanticHits(
    service.search(int8, k),
    embedded.modelId,
    record?.rawChecksum,
    options?.longLiveQuery
  )
  const rawScaleSq = INT8_QUANT_SCALE * INT8_QUANT_SCALE
  const mapped = mapSemanticHitsToVerses(hits.map((hit) => hit.canonicalTextId))
  const ranks = competitionRanks(hits.map((hit) => hit.score))
  const byText = new Map(
    hits.map((hit, index) => [
      hit.canonicalTextId,
      {
        rank: ranks[index]!,
        cosine: Math.min(1, Math.max(0, hit.score / rawScaleSq))
      }
    ])
  )
  const topCosine = hits[0] ? Math.min(1, Math.max(0, hits[0].score / rawScaleSq)) : 0
  const secondHit = hits.find((h, i) => i > 0 && h.canonicalTextId !== hits[0]?.canonicalTextId)
  const fallbackFloor = options?.longLiveQuery ? 0.69 : 0.65
  const secondCosine = secondHit
    ? Math.min(1, Math.max(0, secondHit.score / rawScaleSq))
    : fallbackFloor
  const topMargin = Math.max(0, topCosine - secondCosine)

  return mapped.map((row) => {
    const info = byText.get(row.canonicalTextId)
    const rank = info?.rank ?? mapped.length
    return {
      source: 'semantic' as const,
      canonicalVerseId: row.canonicalVerseId,
      rank,
      chunkId: row.chunkId,
      ...(info ? { semanticScore: info.cosine } : {}),
      ...(rank === 1 ? { semanticMargin: topMargin } : {})
    }
  })
}

async function productionSemanticReadiness(): Promise<SemanticReadiness> {
  const service = await getIndexService()
  if (service.getActive()) return 'ready'
  return 'unavailable'
}

export interface RetrievalEngine {
  search(options: RetrievalSearchOptions): Promise<RetrievalSearchResult>
  searchSongs(query: string, limit?: number): Promise<SongWithTags[]>
}

export function resolveReferenceCanonicalIds(
  rawIds: readonly string[],
  getOrdinal: (canonicalVerseId: string) => number | null
): string[] {
  const valid: string[] = []
  const seen = new Set<string>()
  const pushValid = (id: string): void => {
    if (!seen.has(id) && getOrdinal(id) != null) {
      seen.add(id)
      valid.push(id)
    }
  }

  for (const id of rawIds) {
    if (getOrdinal(id) != null) {
      pushValid(id)
      continue
    }
    const parts = id.split('.')
    if (parts.length !== 3) continue
    const [bookId, chStr, vStr] = parts
    const chapter = Number(chStr)
    const verse = Number(vStr)
    if (!bookId || !Number.isInteger(chapter) || !Number.isInteger(verse) || chapter < 1) {
      continue
    }
    const canonLoaded = getOrdinal(`${bookId}.1.1`) != null
    if (!canonLoaded) {
      // Stubbed/minimal getOrdinal (e.g. unit tests without canon data): keep raw id.
      if (!seen.has(id)) {
        seen.add(id)
        valid.push(id)
      }
      continue
    }
    const chapterStartId = `${bookId}.${chapter}.1`
    if (getOrdinal(chapterStartId) == null) {
      // Single-chapter books (e.g. Philemon, Jude): "Philemon 3" -> PHM.1.3
      if (chapter > 1 && getOrdinal(`${bookId}.2.1`) == null) {
        pushValid(`${bookId}.1.${chapter}`)
      }
      // Fused ASR digit recovery (e.g. "John 316" -> JHN.3.16, "Psalm 231" -> PSA.23.1)
      if (verse === 1 && chStr.length >= 2 && chStr.length <= 4) {
        for (let split = 1; split < chStr.length; split += 1) {
          const chPart = chStr.slice(0, split)
          const vsPart = chStr.slice(split)
          if (vsPart.startsWith('0')) continue
          const splitCh = Number(chPart)
          const splitVs = Number(vsPart)
          if (splitCh >= 1 && splitVs >= 1) {
            pushValid(`${bookId}.${splitCh}.${splitVs}`)
          }
        }
      }
      continue
    }
    // Near-miss recovery: probe last valid verse in chapter (within 5 verses) or chapter:1,
    // and next chapter with the same or modulo-10 verse (e.g. Genesis 15:22 -> 15:21 / 16:2).
    let foundNearInChapter = false
    for (let v = verse - 1; v >= Math.max(1, verse - 5); v -= 1) {
      const candidate = `${bookId}.${chapter}.${v}`
      if (getOrdinal(candidate) != null) {
        pushValid(candidate)
        foundNearInChapter = true
        break
      }
    }
    if (!foundNearInChapter) {
      pushValid(`${bookId}.${chapter}.1`)
    }
    pushValid(`${bookId}.${chapter + 1}.${verse}`)
    if (verse > 10) {
      pushValid(`${bookId}.${chapter + 1}.${verse % 10 || 10}`)
    }
  }
  return valid
}

export function createRetrievalEngine(deps: RetrievalEngineDeps): RetrievalEngine {
  return {
    async search(options: RetrievalSearchOptions): Promise<RetrievalSearchResult> {
      const rawQuery = options.query.trim()
      // Only a new directive after a contrast supersedes an earlier citation.
      // Keep ordinary lists of explicitly requested references together.
      const retarget =
        options.surface === 'live' &&
        /\b(?:but|instead|however)\s+(?:(?:today|now|please)\s+)*(?:(?:let us|let's)\s+)?(?:turn|read|look|open)\b/iu.exec(
          rawQuery
        )
      const query = retarget
        ? rawQuery.slice(retarget.index + retarget[0].length).trim() || rawQuery
        : rawQuery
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
          partial: emptySemanticPartial(true)
        }
      }

      const parsed = deps.parse(query, options.languageTag, 'auto')
      let rawRefIds = parsed.ok ? parsed.value.canonicalIds : []
      const chapterFallbacks = new Set<string>()
      if (rawRefIds.length === 0 && deps.parseEmbedded) {
        const embedded = deps.parseEmbedded(query, options.languageTag)
        rawRefIds = embedded.flatMap((entry) => entry.canonicalIds)
        if (surface === 'live') {
          const explicitStarts = new Set<string>()
          const namedChapters = new Set<string>()
          for (const { bookId, segments } of embedded) {
            if (!bookId) continue
            for (const { chapter, start } of segments) {
              const id = formatCanonicalVerseId(bookId, chapter, 1)
              if (start == null) chapterFallbacks.add(id)
              else {
                namedChapters.add(id)
                if (start === 1) explicitStarts.add(id)
              }
            }
          }
          // Resolve superseded defaults before adjacent verses can be fused into
          // a range. Explicit verse one must survive even if it shares the ID.
          for (const id of explicitStarts) chapterFallbacks.delete(id)
          rawRefIds = rawRefIds.filter((id) => !chapterFallbacks.has(id) || !namedChapters.has(id))
          for (const id of namedChapters) chapterFallbacks.delete(id)
        }
      }
      // A current explicit citation takes precedence over a mention, denial, or
      // ambiguous quotation elsewhere in the utterance. Historical citations
      // may yield to independently verified wording that follows them.
      const mentionsPast = /\b(?:previously|earlier|last (?:week|time|group)|yesterday)\b/iu.test(
        query
      )
      const wording =
        surface === 'live' && (!rawRefIds.length || mentionsPast)
          ? deps.inspectLiveWording?.(query, translationIds, options.nearbyVerse)
          : undefined
      let corroboration: SourceHit[] = []
      let terminalResult: SemanticRaceResult | undefined
      const semanticOptions = {
        supersedeKey: options.supersedeKey ?? 'live-semantic',
        signal: options.signal
      }
      if (wording?.terminalQuery) {
        const ready = (await deps.getSemanticReadiness?.()) ?? 'ready'
        if (ready === 'ready') {
          const outcome = await raceSemanticSearch(
            deps.semanticSearch(wording.terminalQuery, semanticK, semanticOptions),
            profile.semanticTimeoutMs
          )
          terminalResult = outcome
          if (outcome.kind === 'ok')
            corroboration = outcome.hits.filter(
              (hit) => hit.rank === 1 && hit.canonicalVerseId === wording.exact[0]?.canonicalVerseId
            )
        }
      }
      const confirmed = wording?.exact.length && (!wording.terminalQuery || corroboration.length)
      if (
        wording &&
        (confirmed || (!rawRefIds.length && (wording.ambiguous || wording.reported)))
      ) {
        const hits = [...wording.exact, ...corroboration]
        return {
          query,
          surface,
          profileVersion: profile.version,
          candidates: fuseSourceHits(hits, profile.rrfK).map((candidate) => ({
            ...candidate,
            verifiedWording: true
          })),
          partial: {
            semantic: false,
            semanticOutcome: wording.reported
              ? 'reported_wording'
              : wording.ambiguous
                ? 'ambiguous_wording'
                : 'wording_resolved'
          },
          ...(options.includeFusionDebug
            ? { fusionDebug: buildFusionDebug(hits, profile.rrfK) }
            : {})
        }
      }
      // Exact citations have a complete answer. Preserve their order, ranges and gaps,
      // and avoid a semantic neighbor being attached to the verse the operator named.
      const exactOrdinals = new Map([...new Set(rawRefIds)].map((id) => [id, deps.getOrdinal(id)]))
      if (exactOrdinals.size && [...exactOrdinals.values()].every((ordinal) => ordinal != null)) {
        const ids = [...exactOrdinals.keys()]
        const hits = sourceHitsFromCanonicalIds('reference', ids)
        const candidates = fuseSourceHits(hits, profile.rrfK)
        // A missing ordinal keeps the inferred verse standalone during expansion.
        const passages = expandAdjacentCandidates(
          candidates,
          (id) => (chapterFallbacks.has(id) ? null : (exactOrdinals.get(id) ?? null)),
          1,
          profile.maxSpanVerses
        )
        return {
          query,
          profileVersion: profile.version,
          surface,
          candidates: passages.slice(0, limit),
          ...(chapterFallbacks.size ? { chapterFallbackIds: [...chapterFallbacks] } : {}),
          partial: { semantic: false, semanticOutcome: 'reference_resolved' },
          ...(options.includeFusionDebug
            ? { fusionDebug: buildFusionDebug(hits, profile.rrfK) }
            : {})
        }
      }
      const validRefIds = resolveReferenceCanonicalIds(rawRefIds, deps.getOrdinal)
      const validChapterFallbacks = validRefIds.filter((id) => chapterFallbacks.has(id))
      const referenceHits =
        validRefIds.length > 0 ? sourceHitsFromCanonicalIds('reference', validRefIds) : []

      const lexicalHits = deps.lexicalSearch(query, translationIds, profile.lexicalLimit)

      let semanticHits: SourceHit[] = []
      let semanticOutcome: SemanticOutcome = 'included'

      const readiness = deps.getSemanticReadiness ? await deps.getSemanticReadiness() : 'ready'
      if (readiness !== 'ready') {
        semanticOutcome = readinessToOutcome(readiness)
      } else {
        const liveSupersedeKey =
          options.supersedeKey ?? (surface === 'live' ? 'live-semantic' : undefined)
        const raced =
          wording?.terminalQuery === query.toLowerCase() && terminalResult
            ? terminalResult
            : await raceSemanticSearch(
                deps.semanticSearch(query, semanticK, {
                  supersedeKey: liveSupersedeKey,
                  signal: options.signal,
                  ...(surface === 'live' && query.split(/\s+/u).length >= 24
                    ? { longLiveQuery: true }
                    : {})
                }),
                profile.semanticTimeoutMs
              )
        if (raced.kind === 'ok') {
          semanticHits = raced.hits
          semanticOutcome = 'included'
        } else if (raced.kind === 'unavailable') {
          semanticOutcome = 'unavailable'
        } else if (raced.kind === 'timeout') {
          semanticOutcome = 'timed_out'
        } else {
          semanticOutcome = 'failed'
        }
      }

      if (surface === 'live' && deps.incidentalShortVerseIds && semanticHits.length) {
        const excluded = deps.incidentalShortVerseIds(
          query,
          semanticHits.map((hit) => hit.canonicalVerseId),
          translationIds
        )
        semanticHits = semanticHits.filter((hit) => !excluded.has(hit.canonicalVerseId))
      }
      const fused = fuseSourceHits(
        [...referenceHits, ...lexicalHits, ...semanticHits],
        profile.rrfK,
        {
          agreementCap: profile.agreementCap
        }
      )
      const scoreOverlapFn = deps.scoreLiveCandidateOverlap
      const scoredFused =
        surface === 'live' && scoreOverlapFn
          ? (() => {
              const topSemanticIds = fused
                .filter((c) => c.sources.includes('semantic'))
                .sort(
                  (a, b) =>
                    (a.sourceRanks?.semantic ?? Number.POSITIVE_INFINITY) -
                    (b.sourceRanks?.semantic ?? Number.POSITIVE_INFINITY)
                )
                .slice(0, 5)
                .map((c) => c.canonicalVerseId)
              const overlaps = scoreOverlapFn(query, topSemanticIds, translationIds)
              if (overlaps.size === 0) return fused
              return fused.map((c) => {
                const ov = overlaps.get(c.canonicalVerseId)
                return ov ? { ...c, lexicalOverlap: ov.overlap, lexicalOverlapCount: ov.count } : c
              })
            })()
          : fused

      const finalCandidates = expandAdjacentCandidates(
        scoredFused,
        (id) => (chapterFallbacks.has(id) ? null : deps.getOrdinal(id)),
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
        candidates: finalCandidates.slice(0, limit),
        ...(validChapterFallbacks.length ? { chapterFallbackIds: validChapterFallbacks } : {}),
        partial: {
          semantic: semanticOutcome !== 'included',
          semanticOutcome
        },
        ...(fusionDebug ? { fusionDebug } : {})
      }
    },
    async searchSongs(query: string, limit?: number): Promise<SongWithTags[]> {
      const fn = deps.searchSongs ?? searchSongsRepo
      return fn(query, limit)
    }
  }
}

function productionDeps(): RetrievalEngineDeps {
  return {
    profileFor: profileForSurface,
    inspectLiveWording,
    incidentalShortVerseIds,
    scoreLiveCandidateOverlap,
    parse: parseScriptureReferenceQuery,
    parseEmbedded: parseEmbeddedScriptureReferences,
    lexicalSearch: lexicalToSourceHits,
    semanticSearch: semanticToSourceHits,
    getOrdinal: (id) => getCanonicalVerse(id)?.ordinal ?? null,
    getSemanticReadiness: productionSemanticReadiness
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
