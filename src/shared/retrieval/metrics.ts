import type { ClassMetrics, QueryClass, QueryMetric, RankedHit } from './types'

const K_VALUES = [1, 3, 5] as const

function hitMatchesExpected(expected: ReadonlySet<string>, hit: RankedHit): boolean {
  const ids = hit.canonicalVerseIds ?? [hit.canonicalVerseId]
  return ids.some((id) => expected.has(id))
}

export function recallAtK(
  expected: ReadonlySet<string>,
  hits: readonly RankedHit[],
  k: number
): number {
  if (expected.size === 0) {
    return 0
  }
  return hits.slice(0, k).some((hit) => hitMatchesExpected(expected, hit)) ? 1 : 0
}

export function precisionAtK(
  expected: ReadonlySet<string>,
  hits: readonly RankedHit[],
  k: number
): number {
  const top = hits.slice(0, k)
  if (top.length === 0) {
    return 0
  }
  const relevant = top.filter((hit) => hitMatchesExpected(expected, hit)).length
  return relevant / top.length
}

export function meanReciprocalRank(
  expected: ReadonlySet<string>,
  hits: readonly RankedHit[]
): number {
  const index = hits.findIndex((hit) => hitMatchesExpected(expected, hit))
  if (index < 0) {
    return 0
  }
  return 1 / (index + 1)
}

export function scoreQuery(
  queryId: string,
  queryClass: QueryClass,
  language: string,
  surface: QueryMetric['surface'],
  expectedIds: readonly string[],
  hits: readonly RankedHit[],
  wordingSource?: string
): QueryMetric {
  const expected = new Set(expectedIds)
  const precisionAt5 = precisionAtK(expected, hits, 5)
  const recalled = hits
    .slice(0, Math.max(hits.length, 5))
    .flatMap((hit) => hit.canonicalVerseIds ?? [hit.canonicalVerseId])
    .filter((id) => expected.has(id))
  const recalledSet = new Set(recalled)

  return {
    queryId,
    class: queryClass,
    language,
    surface,
    wordingSource,
    recallAt1: recallAtK(expected, hits, 1),
    recallAt3: recallAtK(expected, hits, 3),
    recallAt5: recallAtK(expected, hits, 5),
    mrr: meanReciprocalRank(expected, hits),
    precisionAt1: precisionAtK(expected, hits, 1),
    precisionAt3: precisionAtK(expected, hits, 3),
    precisionAt5,
    falsePositiveRate: 1 - precisionAt5,
    recalledAllExpected: expected.size > 0 && [...expected].every((id) => recalledSet.has(id)),
    topHits: hits.slice(0, 5)
  }
}

export function aggregateByClass(metrics: readonly QueryMetric[]): ClassMetrics[] {
  const groups = new Map<string, QueryMetric[]>()
  for (const metric of metrics) {
    const key = metric.class
    const list = groups.get(key)
    if (list) {
      list.push(metric)
    } else {
      groups.set(key, [metric])
    }
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([queryClass, rows]) => meanMetrics(queryClass, rows))
}

function meanMetrics(queryClass: string, rows: readonly QueryMetric[]): ClassMetrics {
  const n = rows.length || 1
  const sum = (field: keyof QueryMetric): number =>
    rows.reduce((total, row) => total + Number(row[field]), 0)

  return {
    class: queryClass,
    queryCount: rows.length,
    recallAt1: sum('recallAt1') / n,
    recallAt3: sum('recallAt3') / n,
    recallAt5: sum('recallAt5') / n,
    mrr: sum('mrr') / n,
    precisionAt1: sum('precisionAt1') / n,
    precisionAt3: sum('precisionAt3') / n,
    precisionAt5: sum('precisionAt5') / n,
    falsePositiveRate: sum('falsePositiveRate') / n,
    recalledAllExpectedRate: sum('recalledAllExpected') / n
  }
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0
  }
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[index] ?? 0
}

export const METRIC_K_VALUES = K_VALUES
