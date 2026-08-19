import type { RankedHit } from './types'

export interface VectorRow {
  chunkId: string
  canonicalVerseId: string
  canonicalVerseIds?: readonly string[]
}

export interface ExactSearchIndex {
  dimension: number
  rows: readonly VectorRow[]
  float32?: Float32Array
  int8?: Int8Array
}

function pushHit(best: RankedHit[], hit: RankedHit, k: number): void {
  if (best.length < k) {
    best.push(hit)
    best.sort((a, b) => b.score - a.score)
    return
  }
  const last = best[best.length - 1]
  if (!last || hit.score <= last.score) {
    return
  }
  best[best.length - 1] = hit
  best.sort((a, b) => b.score - a.score)
}

function collapseHits(hits: readonly RankedHit[]): RankedHit[] {
  const byChunk = new Map<string, RankedHit>()
  for (const hit of hits) {
    const current = byChunk.get(hit.chunkId)
    if (!current || hit.score > current.score) {
      byChunk.set(hit.chunkId, hit)
    }
  }

  const byVerse = new Map<string, RankedHit>()
  for (const hit of byChunk.values()) {
    const key = hit.canonicalVerseId
    const current = byVerse.get(key)
    if (!current || hit.score > current.score) {
      byVerse.set(key, hit)
    }
  }
  return [...byVerse.values()].sort((a, b) => b.score - a.score)
}

function hitFromRow(meta: VectorRow, score: number): RankedHit {
  const ids =
    meta.canonicalVerseIds && meta.canonicalVerseIds.length > 0
      ? meta.canonicalVerseIds
      : [meta.canonicalVerseId]
  return {
    canonicalVerseId: ids[0] ?? meta.canonicalVerseId,
    canonicalVerseIds: ids,
    chunkId: meta.chunkId,
    score
  }
}

export function exactCosineTopK(
  index: ExactSearchIndex,
  query: Float32Array | Int8Array,
  k: number
): RankedHit[] {
  if (k <= 0 || index.rows.length === 0) {
    return []
  }
  if (query.length !== index.dimension) {
    throw new Error(`Query dimension ${query.length} != index dimension ${index.dimension}`)
  }

  const hits: RankedHit[] = []
  const rowCount = index.rows.length

  if (index.int8 && query instanceof Int8Array) {
    const matrix = index.int8
    for (let row = 0; row < rowCount; row += 1) {
      const offset = row * index.dimension
      let dot = 0
      for (let d = 0; d < index.dimension; d += 1) {
        dot += (matrix[offset + d] ?? 0) * (query[d] ?? 0)
      }
      const meta = index.rows[row]
      if (!meta) continue
      pushHit(hits, hitFromRow(meta, dot), k * 4)
    }
  } else if (index.float32 && query instanceof Float32Array) {
    const matrix = index.float32
    for (let row = 0; row < rowCount; row += 1) {
      const offset = row * index.dimension
      let dot = 0
      for (let d = 0; d < index.dimension; d += 1) {
        dot += (matrix[offset + d] ?? 0) * (query[d] ?? 0)
      }
      const meta = index.rows[row]
      if (!meta) continue
      pushHit(hits, hitFromRow(meta, dot), k * 4)
    }
  } else {
    throw new Error('Index and query must share a typed-array kind')
  }

  return collapseHits(hits).slice(0, k)
}

export function vectorBytes(rowCount: number, dimension: number, bytesPerValue: number): number {
  return rowCount * dimension * bytesPerValue
}
