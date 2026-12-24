import { compareCanonicalIds, parseCanonicalVerseId } from './canonicalRef'

export type RetrievalSource = 'reference' | 'lexical' | 'semantic'

export interface SourceHit {
  source: RetrievalSource
  canonicalVerseId: string
  rank: number
  chunkId?: string | null
  /** Present on lexical hits — which translation produced the hit (VRS-133). */
  translationId?: string | null
  /** Normalized cosine similarity in [0, 1] when available on semantic hits (VRS-354). */
  semanticScore?: number
  /** Rank-1 vs rank-2 cosine gap in [0, 1] when available on semantic hits (VRS-354). */
  semanticMargin?: number
}

export interface RetrievalCandidate {
  /** Full verse wording or a unique nearby continuation verified against installed translations. */
  verifiedWording?: boolean
  canonicalVerseId: string
  spanEndVerseId: string
  /** Raw RRF fusion score for deterministic ordering/debug — not confidence. */
  score: number
  sources: RetrievalSource[]
  chunkIds: string[]
  /** Best (lowest) list rank per contributing source for promotion mapping (VRS-322). */
  sourceRanks?: Partial<Record<RetrievalSource, number>>
  /** Distinct lexical translation ids that contributed after the agreement cap. */
  agreementCount?: number
  agreementTranslationIds?: string[]
  /** Normalized semantic cosine similarity in [0, 1] (VRS-354). */
  semanticScore?: number
  /** Top-1 vs top-2 distinct-verse semantic cosine margin in [0, 1] (VRS-354). */
  semanticMargin?: number
  /** Ratio of distinctive query content tokens matched in the verse text (VRS-354). */
  lexicalOverlap?: number
  /** Count of distinctive query content tokens matched in the verse text (VRS-354). */
  lexicalOverlapCount?: number
}

export interface RetrievalFusionSourceContribution {
  source: RetrievalSource
  rank: number
  rrfContribution: number
  chunkId?: string | null
}

export interface RetrievalFusionCandidateDebug {
  canonicalVerseId: string
  fusedScore: number
  sources: RetrievalSource[]
  contributions: RetrievalFusionSourceContribution[]
}

export interface RetrievalFusionDebug {
  rrfK: number
  referenceHits: SourceHit[]
  lexicalHits: SourceHit[]
  semanticHits: SourceHit[]
  fused: RetrievalFusionCandidateDebug[]
}

export function reciprocalRankScore(rank: number, rrfK: number): number {
  if (rank < 1 || rrfK <= 0) return 0
  return 1 / (rrfK + rank)
}

function uniqueSources(sources: readonly RetrievalSource[]): RetrievalSource[] {
  return [...new Set(sources)]
}

function uniqueChunkIds(ids: readonly (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((id): id is string => Boolean(id && id.length > 0)))]
}

function hasReference(candidate: RetrievalCandidate): boolean {
  return candidate.sources.includes('reference')
}

/** Keep the best (lowest) list rank per verse per source (and per translation for lexical). */
function bestRankBySourceVerse(hits: readonly SourceHit[]): {
  ranks: Array<{
    source: RetrievalSource
    canonicalVerseId: string
    rank: number
    translationId?: string | null
  }>
  chunkIdsByVerse: Map<string, Array<string | null | undefined>>
} {
  const ranks = new Map<
    string,
    {
      source: RetrievalSource
      canonicalVerseId: string
      rank: number
      translationId?: string | null
    }
  >()
  const chunkIdsByVerse = new Map<string, Array<string | null | undefined>>()

  for (const hit of hits) {
    if (!hit.canonicalVerseId) continue
    const key =
      hit.source === 'lexical' && hit.translationId
        ? `${hit.source}\0${hit.canonicalVerseId}\0${hit.translationId}`
        : `${hit.source}\0${hit.canonicalVerseId}`
    const previous = ranks.get(key)
    if (!previous || hit.rank < previous.rank) {
      ranks.set(key, {
        source: hit.source,
        canonicalVerseId: hit.canonicalVerseId,
        rank: hit.rank,
        translationId: hit.translationId
      })
    }
    const chunks = chunkIdsByVerse.get(hit.canonicalVerseId) ?? []
    chunks.push(hit.chunkId)
    chunkIdsByVerse.set(hit.canonicalVerseId, chunks)
  }

  return { ranks: [...ranks.values()], chunkIdsByVerse }
}

function semanticMetaByVerse(
  hits: readonly SourceHit[]
): Map<string, { semanticScore?: number; semanticMargin?: number }> {
  const meta = new Map<string, { semanticScore?: number; semanticMargin?: number }>()
  for (const hit of hits) {
    if (hit.source !== 'semantic' || !hit.canonicalVerseId) continue
    if (hit.semanticScore == null && hit.semanticMargin == null) continue
    const prev = meta.get(hit.canonicalVerseId) ?? {}
    meta.set(hit.canonicalVerseId, {
      ...(hit.semanticScore != null
        ? {
            semanticScore:
              prev.semanticScore != null
                ? Math.max(prev.semanticScore, hit.semanticScore)
                : hit.semanticScore
          }
        : prev.semanticScore != null
          ? { semanticScore: prev.semanticScore }
          : {}),
      ...(hit.semanticMargin != null
        ? {
            semanticMargin:
              prev.semanticMargin != null
                ? Math.max(prev.semanticMargin, hit.semanticMargin)
                : hit.semanticMargin
          }
        : prev.semanticMargin != null
          ? { semanticMargin: prev.semanticMargin }
          : {})
    })
  }
  return meta
}

export interface FuseSourceHitsOptions {
  /** Max lexical translation contributions per verse (VRS-133 agreement boost cap). */
  agreementCap?: number
}

/** Collapse hits that share a canonical verse id; RRF-sum scores across sources. */
export function fuseSourceHits(
  hits: readonly SourceHit[],
  rrfK: number,
  options?: FuseSourceHitsOptions
): RetrievalCandidate[] {
  const agreementCap =
    options?.agreementCap && options.agreementCap > 0
      ? options.agreementCap
      : Number.POSITIVE_INFINITY
  const { ranks, chunkIdsByVerse } = bestRankBySourceVerse(hits)
  const semanticMeta = semanticMetaByVerse(hits)
  const byVerse = new Map<
    string,
    {
      score: number
      sources: RetrievalSource[]
      sourceRanks: Partial<Record<RetrievalSource, number>>
      agreementTranslationIds: string[]
    }
  >()

  // Apply agreement cap: keep best (lowest rank) lexical translation hits per verse.
  const lexicalByVerse = new Map<string, typeof ranks>()
  const nonLexical: typeof ranks = []
  for (const hit of ranks) {
    if (hit.source === 'lexical') {
      const list = lexicalByVerse.get(hit.canonicalVerseId) ?? []
      list.push(hit)
      lexicalByVerse.set(hit.canonicalVerseId, list)
    } else {
      nonLexical.push(hit)
    }
  }
  const cappedLexical: typeof ranks = []
  for (const [, list] of lexicalByVerse) {
    list.sort(
      (a, b) => a.rank - b.rank || (a.translationId ?? '').localeCompare(b.translationId ?? '')
    )
    cappedLexical.push(...list.slice(0, Number.isFinite(agreementCap) ? agreementCap : list.length))
  }

  for (const hit of [...nonLexical, ...cappedLexical]) {
    const add = reciprocalRankScore(hit.rank, rrfK)
    const current = byVerse.get(hit.canonicalVerseId)
    if (!current) {
      byVerse.set(hit.canonicalVerseId, {
        score: add,
        sources: [hit.source],
        sourceRanks: { [hit.source]: hit.rank },
        agreementTranslationIds:
          hit.source === 'lexical' && hit.translationId ? [hit.translationId] : []
      })
      continue
    }
    current.score += add
    current.sources.push(hit.source)
    const previousRank = current.sourceRanks[hit.source]
    if (previousRank == null || hit.rank < previousRank) {
      current.sourceRanks[hit.source] = hit.rank
    }
    if (hit.source === 'lexical' && hit.translationId) {
      if (!current.agreementTranslationIds.includes(hit.translationId)) {
        current.agreementTranslationIds.push(hit.translationId)
      }
    }
  }

  return [...byVerse.entries()]
    .map(([canonicalVerseId, value]) => {
      const sem = semanticMeta.get(canonicalVerseId)
      return {
        canonicalVerseId,
        spanEndVerseId: canonicalVerseId,
        score: value.score,
        sources: uniqueSources(value.sources),
        sourceRanks: value.sourceRanks,
        chunkIds: uniqueChunkIds(chunkIdsByVerse.get(canonicalVerseId) ?? []),
        agreementCount: value.agreementTranslationIds.length,
        agreementTranslationIds: value.agreementTranslationIds,
        ...(sem?.semanticScore != null ? { semanticScore: sem.semanticScore } : {}),
        ...(sem?.semanticMargin != null ? { semanticMargin: sem.semanticMargin } : {})
      }
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(hasReference(b)) - Number(hasReference(a)) ||
        compareCanonicalIds(a.canonicalVerseId, b.canonicalVerseId)
    )
}

/** Per-source RRF contributions for diagnostics (VRS-228). */
export function buildFusionDebug(
  hits: readonly SourceHit[],
  rrfK: number,
  options?: FuseSourceHitsOptions
): RetrievalFusionDebug {
  const agreementCap =
    options?.agreementCap && options.agreementCap > 0
      ? options.agreementCap
      : Number.POSITIVE_INFINITY
  const referenceHits = hits.filter((hit) => hit.source === 'reference')
  const lexicalHits = hits.filter((hit) => hit.source === 'lexical')
  const semanticHits = hits.filter((hit) => hit.source === 'semantic')
  const { ranks } = bestRankBySourceVerse(hits)
  const chunkBySourceVerse = new Map<string, string | null | undefined>()
  for (const hit of hits) {
    const key =
      hit.source === 'lexical' && hit.translationId
        ? `${hit.source}\0${hit.canonicalVerseId}\0${hit.translationId}`
        : `${hit.source}\0${hit.canonicalVerseId}`
    if (!chunkBySourceVerse.has(key)) {
      chunkBySourceVerse.set(key, hit.chunkId)
    }
  }

  const lexicalByVerse = new Map<string, typeof ranks>()
  const nonLexical: typeof ranks = []
  for (const hit of ranks) {
    if (hit.source === 'lexical') {
      const list = lexicalByVerse.get(hit.canonicalVerseId) ?? []
      list.push(hit)
      lexicalByVerse.set(hit.canonicalVerseId, list)
    } else {
      nonLexical.push(hit)
    }
  }
  const cappedLexical: typeof ranks = []
  for (const [, list] of lexicalByVerse) {
    list.sort(
      (a, b) => a.rank - b.rank || (a.translationId ?? '').localeCompare(b.translationId ?? '')
    )
    cappedLexical.push(...list.slice(0, Number.isFinite(agreementCap) ? agreementCap : list.length))
  }

  const contributionsByVerse = new Map<string, RetrievalFusionSourceContribution[]>()
  const fusedScoreByVerse = new Map<string, number>()
  const sourcesByVerse = new Map<string, RetrievalSource[]>()

  for (const hit of [...nonLexical, ...cappedLexical]) {
    const contribution = reciprocalRankScore(hit.rank, rrfK)
    const chunkKey =
      hit.source === 'lexical' && hit.translationId
        ? `${hit.source}\0${hit.canonicalVerseId}\0${hit.translationId}`
        : `${hit.source}\0${hit.canonicalVerseId}`
    const list = contributionsByVerse.get(hit.canonicalVerseId) ?? []
    list.push({
      source: hit.source,
      rank: hit.rank,
      rrfContribution: contribution,
      chunkId: chunkBySourceVerse.get(chunkKey)
    })
    contributionsByVerse.set(hit.canonicalVerseId, list)
    fusedScoreByVerse.set(
      hit.canonicalVerseId,
      (fusedScoreByVerse.get(hit.canonicalVerseId) ?? 0) + contribution
    )
    const sources = sourcesByVerse.get(hit.canonicalVerseId) ?? []
    sources.push(hit.source)
    sourcesByVerse.set(hit.canonicalVerseId, sources)
  }

  const fused: RetrievalFusionCandidateDebug[] = [...fusedScoreByVerse.entries()]
    .map(([canonicalVerseId, fusedScore]) => ({
      canonicalVerseId,
      fusedScore,
      sources: uniqueSources(sourcesByVerse.get(canonicalVerseId) ?? []),
      contributions: contributionsByVerse.get(canonicalVerseId) ?? []
    }))
    .sort(
      (a, b) =>
        b.fusedScore - a.fusedScore ||
        Number(b.sources.includes('reference')) - Number(a.sources.includes('reference')) ||
        compareCanonicalIds(a.canonicalVerseId, b.canonicalVerseId)
    )

  return {
    rrfK,
    referenceHits: [...referenceHits],
    lexicalHits: [...lexicalHits],
    semanticHits: [...semanticHits],
    fused
  }
}

export function expandAdjacentCandidates(
  candidates: readonly RetrievalCandidate[],
  getOrdinal: (canonicalVerseId: string) => number | null,
  spanWindow: number,
  maxSpanVerses: number
): RetrievalCandidate[] {
  if (candidates.length === 0 || spanWindow < 1 || maxSpanVerses < 2) {
    return [...candidates]
  }

  const located = candidates
    .map((candidate) => {
      const ordinal = getOrdinal(candidate.canonicalVerseId)
      const parsed = parseCanonicalVerseId(candidate.canonicalVerseId)
      return ordinal == null || !parsed ? null : { candidate, ordinal, bookId: parsed.bookId }
    })
    .filter(
      (row): row is { candidate: RetrievalCandidate; ordinal: number; bookId: string } =>
        row != null
    )
    .sort((a, b) => a.ordinal - b.ordinal)

  const used = new Set<string>()
  const expanded: RetrievalCandidate[] = []

  for (let i = 0; i < located.length; i += 1) {
    const seed = located[i]
    if (used.has(seed.candidate.canonicalVerseId)) continue

    let endIndex = i
    let spanLen = 1
    while (endIndex + 1 < located.length) {
      const next = located[endIndex + 1]
      if (next.bookId !== located[endIndex].bookId) break
      const gap = next.ordinal - located[endIndex].ordinal
      if (gap < 1 || gap > spanWindow) break
      if (spanLen + 1 > maxSpanVerses) break
      endIndex += 1
      spanLen += 1
    }

    const group = located.slice(i, endIndex + 1)
    for (const row of group) {
      used.add(row.candidate.canonicalVerseId)
    }

    const first = group[0].candidate
    const last = group[group.length - 1].candidate
    const agreementIds = [
      ...new Set(group.flatMap((row) => row.candidate.agreementTranslationIds ?? []))
    ]
    const sourceRanks: Partial<Record<RetrievalSource, number>> = {}
    for (const row of group) {
      const ranks = row.candidate.sourceRanks
      if (!ranks) continue
      for (const source of Object.keys(ranks) as RetrievalSource[]) {
        const rank = ranks[source]
        if (rank == null) continue
        const previous = sourceRanks[source]
        if (previous == null || rank < previous) sourceRanks[source] = rank
      }
    }
    const semanticScores = group
      .map((r) => r.candidate.semanticScore)
      .filter((v): v is number => v != null)
    const semanticMargins = group
      .map((r) => r.candidate.semanticMargin)
      .filter((v): v is number => v != null)
    const lexicalOverlaps = group
      .map((r) => r.candidate.lexicalOverlap)
      .filter((v): v is number => v != null)
    const lexicalCounts = group
      .map((r) => r.candidate.lexicalOverlapCount)
      .filter((v): v is number => v != null)
    expanded.push({
      canonicalVerseId: first.canonicalVerseId,
      spanEndVerseId: last.canonicalVerseId,
      score: Math.max(...group.map((row) => row.candidate.score)),
      sources: uniqueSources(group.flatMap((row) => row.candidate.sources)),
      sourceRanks: Object.keys(sourceRanks).length > 0 ? sourceRanks : undefined,
      chunkIds: uniqueChunkIds(group.flatMap((row) => row.candidate.chunkIds)),
      agreementCount: agreementIds.length,
      agreementTranslationIds: agreementIds,
      ...(semanticScores.length > 0 ? { semanticScore: Math.max(...semanticScores) } : {}),
      ...(semanticMargins.length > 0 ? { semanticMargin: Math.max(...semanticMargins) } : {}),
      ...(lexicalOverlaps.length > 0 ? { lexicalOverlap: Math.max(...lexicalOverlaps) } : {}),
      ...(lexicalCounts.length > 0 ? { lexicalOverlapCount: Math.max(...lexicalCounts) } : {})
    })
  }

  const skipped = candidates.filter((candidate) => !used.has(candidate.canonicalVerseId))
  return [...expanded, ...skipped].sort(
    (a, b) =>
      b.score - a.score ||
      Number(hasReference(b)) - Number(hasReference(a)) ||
      compareCanonicalIds(a.canonicalVerseId, b.canonicalVerseId)
  )
}

export function sourceHitsFromCanonicalIds(
  source: RetrievalSource,
  ids: readonly string[]
): SourceHit[] {
  return ids
    .filter((id) => id.length > 0)
    .map((canonicalVerseId, index) => ({
      source,
      canonicalVerseId,
      rank: index + 1
    }))
}
