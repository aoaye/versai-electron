import type { SemanticScoreAdapter } from '../../shared/lyricTracking/evidence/semanticAdapter'
import { l2Normalize } from '../../shared/retrieval/quantize'
import { getModelManager } from '../modelManagerDriver'

const MAX_LINE_CACHE = 512
const MAX_QUERY_CACHE = 64

export type LyricEmbedFn = (
  texts: string[],
  role: 'query' | 'passage'
) => Promise<Float32Array[] | null>

function dotNormalized(a: Float32Array, b: Float32Array): number {
  const len = a.length
  if (len === 0 || len !== b.length) return 0
  let sum = 0
  for (let i = 0; i < len; i += 1) {
    sum += a[i]! * b[i]!
  }
  return Math.max(0, Math.min(1, sum))
}

function setBounded(
  cache: Map<string, Float32Array>,
  key: string,
  value: Float32Array,
  maxSize: number
): void {
  if (cache.has(key)) cache.delete(key)
  cache.set(key, value)
  while (cache.size > maxSize) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

/**
 * Non-blocking semantic lyric matcher backed by the resident `bge-small-en-v1.5`
 * embedding engine (`AI-01`). `score()` reads synchronously from bounded in-memory
 * caches and warms missing vectors asynchronously without blocking live ASR.
 */
export class SemanticLyricAdapter implements SemanticScoreAdapter {
  private readonly embedTexts: LyricEmbedFn
  private getSharedQueryStats = (): { hits: number; misses: number } => ({ hits: 0, misses: 0 })
  private readonly getEpoch: () => number | null
  private epoch: number | null = null
  private generation = 0
  private reads = { queryHits: 0, queryMisses: 0, passageHits: 0, passageMisses: 0 }
  private readonly lineVectors = new Map<string, Float32Array>()
  private readonly queryVectors = new Map<string, Float32Array>()
  private readonly pendingLines = new Set<string>()
  private readonly pendingQueries = new Set<string>()

  constructor(embedTexts: LyricEmbedFn, getEpoch: () => number | null = () => 0) {
    this.embedTexts = embedTexts
    this.getEpoch = getEpoch
  }

  static forActiveModel(): SemanticLyricAdapter {
    let manager: Awaited<ReturnType<typeof getModelManager>> | null = null
    const loading = getModelManager().then((value) => {
      manager = value
      return value
    })
    void loading.catch(() => {})
    const adapter = new SemanticLyricAdapter(
      async (texts, role) => {
        const active = await loading
        if (!active.getActiveEngine()) return null
        const result = await active.embedWithActive(
          texts,
          role,
          role === 'query' ? { supersedeKey: 'lyric-query' } : undefined
        )
        return result.epoch === active.getEngineEpoch() ? result.vectors : null
      },
      () => (manager?.getActiveEngine() ? manager.getEngineEpoch() : null)
    )
    adapter.getSharedQueryStats = () => manager?.getQueryCacheStats() ?? { hits: 0, misses: 0 }
    return adapter
  }

  getCacheStats(): NonNullable<
    import('../../shared/lyricTracking/diagnostics').LyricDiagnosticsSnapshot['embeddingCache']
  > {
    return { lyric: { ...this.reads }, sharedQuery: this.getSharedQueryStats() }
  }

  private syncEpoch(): boolean {
    const epoch = this.getEpoch()
    if (epoch !== this.epoch) {
      this.clear()
      this.epoch = epoch
    }
    return epoch !== null
  }

  score(transcriptMatchingText: string, lineMatchingText: string): number | null {
    const q = transcriptMatchingText.trim()
    const l = lineMatchingText.trim()
    if (!q || !l || !this.syncEpoch()) return null

    const qVec = this.queryVectors.get(q)
    const lVec = this.lineVectors.get(l)
    this.reads[qVec ? 'queryHits' : 'queryMisses'] += 1
    this.reads[lVec ? 'passageHits' : 'passageMisses'] += 1

    if (!lVec) {
      void this.warmTexts([l], 'passage', this.lineVectors, this.pendingLines, MAX_LINE_CACHE)
    }
    if (!qVec) {
      void this.warmTexts([q], 'query', this.queryVectors, this.pendingQueries, MAX_QUERY_CACHE)
    }

    if (!qVec || !lVec) return null
    return dotNormalized(qVec, lVec)
  }

  async warmLines(lines: readonly string[]): Promise<void> {
    if (!this.syncEpoch()) return
    const unique = [
      ...new Set(
        lines
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && !this.lineVectors.has(l) && !this.pendingLines.has(l))
      )
    ].slice(0, MAX_LINE_CACHE)
    if (unique.length === 0) return
    await this.warmTexts(unique, 'passage', this.lineVectors, this.pendingLines, MAX_LINE_CACHE)
  }

  clear(): void {
    this.generation += 1
    this.lineVectors.clear()
    this.queryVectors.clear()
    this.pendingLines.clear()
    this.pendingQueries.clear()
  }

  private async warmTexts(
    texts: string[],
    role: 'query' | 'passage',
    cache: Map<string, Float32Array>,
    pending: Set<string>,
    maxSize: number
  ): Promise<void> {
    const generation = this.generation
    const missing = texts.filter((t) => !cache.has(t) && !pending.has(t))
    if (missing.length === 0) return
    for (const t of missing) pending.add(t)
    try {
      const vectors = await this.embedTexts(missing, role)
      if (!vectors || !this.syncEpoch() || generation !== this.generation) return
      for (let i = 0; i < missing.length && i < vectors.length; i += 1) {
        const vec = vectors[i]
        if (vec && vec.length > 0) {
          setBounded(cache, missing[i]!, l2Normalize(vec), maxSize)
        }
      }
    } catch {
      // Fall back silently to lexical matching when embedding engine is unavailable
    } finally {
      if (generation === this.generation) {
        for (const t of missing) pending.delete(t)
      }
    }
  }
}
