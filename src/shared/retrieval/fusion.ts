import { parseCanonicalVerseId } from './canonicalRef'

export type RetrievalSource = 'reference' | 'lexical' | 'semantic'

export interface SourceHit {
  source: RetrievalSource
  canonicalVerseId: string
  rank: number
  chunkId?: string | null
}

export interface RetrievalCandidate {
  canonicalVerseId: string
  spanEndVerseId: string
  score: number
  sources: RetrievalSource[]
  chunkIds: string[]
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

/** Keep the best (lowest) list rank per verse per source before RRF. */
function bestRankBySourceVerse(hits: readonly SourceHit[]): {
  ranks: Array<{ source: RetrievalSource; canonicalVerseId: string; rank: number }>
  chunkIdsByVerse: Map<string, Array<string | null | undefined>>
} {
  const ranks = new Map<
    string,
    { source: RetrievalSource; canonicalVerseId: string; rank: number }
  >()
  const chunkIdsByVerse = new Map<string, Array<string | null | undefined>>()

  for (const hit of hits) {
    if (!hit.canonicalVerseId) continue
    const key = `${hit.source}\0${hit.canonicalVerseId}`
    const previous = ranks.get(key)
    if (!previous || hit.rank < previous.rank) {
      ranks.set(key, {
        source: hit.source,
        canonicalVerseId: hit.canonicalVerseId,
        rank: hit.rank
      })
    }
    const chunks = chunkIdsByVerse.get(hit.canonicalVerseId) ?? []
    chunks.push(hit.chunkId)
    chunkIdsByVerse.set(hit.canonicalVerseId, chunks)
  }

  return { ranks: [...ranks.values()], chunkIdsByVerse }
}

/** Collapse hits that share a canonical verse id; RRF-sum scores across sources. */
export function fuseSourceHits(hits: readonly SourceHit[], rrfK: number): RetrievalCandidate[] {
  const { ranks, chunkIdsByVerse } = bestRankBySourceVerse(hits)
  const byVerse = new Map<string, { score: number; sources: RetrievalSource[] }>()

  for (const hit of ranks) {
    const add = reciprocalRankScore(hit.rank, rrfK)
    const current = byVerse.get(hit.canonicalVerseId)
    if (!current) {
      byVerse.set(hit.canonicalVerseId, {
        score: add,
        sources: [hit.source]
      })
      continue
    }
    current.score += add
    current.sources.push(hit.source)
  }

  return [...byVerse.entries()]
    .map(([canonicalVerseId, value]) => ({
      canonicalVerseId,
      spanEndVerseId: canonicalVerseId,
      score: value.score,
      sources: uniqueSources(value.sources),
      chunkIds: uniqueChunkIds(chunkIdsByVerse.get(canonicalVerseId) ?? [])
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(hasReference(b)) - Number(hasReference(a)) ||
        a.canonicalVerseId.localeCompare(b.canonicalVerseId)
    )
}

/** Per-source RRF contributions for diagnostics (VRS-228). */
export function buildFusionDebug(hits: readonly SourceHit[], rrfK: number): RetrievalFusionDebug {
  const referenceHits = hits.filter((hit) => hit.source === 'reference')
  const lexicalHits = hits.filter((hit) => hit.source === 'lexical')
  const semanticHits = hits.filter((hit) => hit.source === 'semantic')
  const { ranks } = bestRankBySourceVerse(hits)
  const chunkBySourceVerse = new Map<string, string | null | undefined>()
  for (const hit of hits) {
    const key = `${hit.source}\0${hit.canonicalVerseId}`
    if (!chunkBySourceVerse.has(key)) {
      chunkBySourceVerse.set(key, hit.chunkId)
    }
  }
  const contributionsByVerse = new Map<string, RetrievalFusionSourceContribution[]>()
  const fusedScoreByVerse = new Map<string, number>()
  const sourcesByVerse = new Map<string, RetrievalSource[]>()

  for (const hit of ranks) {
    const contribution = reciprocalRankScore(hit.rank, rrfK)
    const list = contributionsByVerse.get(hit.canonicalVerseId) ?? []
    list.push({
      source: hit.source,
      rank: hit.rank,
      rrfContribution: contribution,
      chunkId: chunkBySourceVerse.get(`${hit.source}\0${hit.canonicalVerseId}`)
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
        a.canonicalVerseId.localeCompare(b.canonicalVerseId)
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
    expanded.push({
      canonicalVerseId: first.canonicalVerseId,
      spanEndVerseId: last.canonicalVerseId,
      score: Math.max(...group.map((row) => row.candidate.score)),
      sources: uniqueSources(group.flatMap((row) => row.candidate.sources)),
      chunkIds: uniqueChunkIds(group.flatMap((row) => row.candidate.chunkIds))
    })
  }

  const skipped = candidates.filter((candidate) => !used.has(candidate.canonicalVerseId))
  return [...expanded, ...skipped].sort(
    (a, b) =>
      b.score - a.score ||
      Number(hasReference(b)) - Number(hasReference(a)) ||
      a.canonicalVerseId.localeCompare(b.canonicalVerseId)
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
