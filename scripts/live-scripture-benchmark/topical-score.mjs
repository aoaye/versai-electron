import topical from './fixtures/operator-topical.v1.json' with { type: 'json' }

export function freshCards({ frames, at }) {
  const seen = new Set(frames[0].cards.map(([id]) => id))
  const fresh = []
  for (const frame of frames.slice(1)) {
    for (const [id, label, group] of frame.cards) {
      if (!id || !label || !group) throw Error('Missing card metadata')
      if (frame.ms >= at && !seen.has(id)) fresh.push({ id, label, group, ms: frame.ms - at })
      seen.add(id)
    }
  }
  return fresh
}

function timing(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  return {
    n: sorted.length,
    p50: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1]
  }
}

export function score(results, fixtures = topical) {
  const summary = {}
  for (const surface of ['manual', 'live', 'frames']) {
    const rows = results[surface]
    if (rows.length !== fixtures.length || rows.some((row, i) => row.query !== fixtures[i].query))
      throw Error('Incomplete replay')
    const cards = surface === 'frames'
    if (!cards && (!rows.some((r) => r.lexical.length) || !rows.some((r) => r.semantic.length)))
      throw Error('Missing index')
    const times = []
    let negativeHits = 0
    const ranks = rows.map((row, i) => {
      const { expected, kind } = fixtures[i]
      if (!cards && row.outcome !== (kind === 'reference' ? 'reference_resolved' : 'included'))
        throw Error('Degraded search for ' + row.query)
      const fresh = cards ? freshCards(row) : []
      const ids = cards ? fresh.map((c) => c.id) : row.ranked.map(([id]) => id)
      if (kind === 'negative' && ids.length) negativeHits++
      const rank = ids.slice(0, 5).findIndex((id) => expected.includes(id)) + 1
      if (kind === 'reference' && !rank) throw Error('Reference control failed')
      if (!cards) times.push(row.ms)
      else if (rank) times.push(fresh[rank - 1].ms)
      return rank || null
    })
    summary[surface] = {
      ...(!cards
        ? {
            gaps: rows.map((row) => ({
              semantic: adjacentGaps(row.semantic, 0.01),
              rrf: adjacentGaps(
                row.candidates.map((c) => [c.canonicalVerseId, c.score]),
                0.0003
              )
            }))
          }
        : {}),
      ranks,
      negativeHits,
      negatives: fixtures.filter((r) => r.kind === 'negative').length,
      timing: timing(times)
    }
  }
  return summary
}

// Descriptive bins for adjacent scores, never a production decision threshold.
export function adjacentGaps(pairs, threshold) {
  const counts = { equal: 0, near: 0 }
  for (let i = 0; i < pairs.length; i++) {
    const value = pairs[i][1]
    if (!Number.isFinite(value)) throw Error('Missing score')
    if (!i) continue
    const gap = pairs[i - 1][1] - value
    if (gap < 0) throw Error('Unsorted scores')
    if (!gap) counts.equal++
    else if (gap <= threshold + Number.EPSILON) counts.near++
  }
  return counts
}
