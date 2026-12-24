import test from 'node:test'
import assert from 'node:assert/strict'
import { freshCards, score, adjacentGaps } from './topical-score.mjs'
import fixtures from './fixtures/operator-topical.v1.json' with { type: 'json' }
const rows = fixtures.map(({ query, kind }) => ({
  query,
  ms: 2,
  candidates: [{ canonicalVerseId: 'PHP.4.6', score: 0.01 }],
  lexical: ['PHP.4.6'],
  semantic: [['PHP.4.6', 1]],
  ranked: [['PHP.4.6']],
  outcome: kind === 'reference' ? 'reference_resolved' : 'included',
  at: 10,
  frames: [
    { cards: [], ms: 0 },
    { ms: 25, cards: [['PHP.4.6', 'Philippians 4:6', 'trigger']] }
  ]
}))
test('exclude retained verses even if regrouped and score new cards only once', () => {
  const old = ['JAS.1.5', 'James 1:5', 'a']
  const next = ['PHP.4.6', 'Philippians 4:6', 'b']
  assert.deepEqual(
    freshCards({
      at: 10,
      frames: [
        { cards: [old], ms: 0 },
        { cards: [[old[0], old[1], 'b'], next], ms: 13 },
        { cards: [next], ms: 14 }
      ]
    }),
    [{ id: next[0], label: next[1], group: 'b', ms: 3 }]
  )
})
test('measure held-out negatives and reject partial, degraded or silent replays', () => {
  const all = { manual: rows, live: rows, frames: rows }
  assert.equal(score(all).frames.negativeHits, 8)
  assert.equal(score(all).frames.timing.p95, 15)
  assert.throws(() => score({ ...all, manual: rows.slice(1) }), /Incomplete/)
  assert.throws(
    () => score({ ...all, live: rows.with(0, { ...rows[0], outcome: 'timeout' }) }),
    /Degraded/
  )
  assert.throws(
    () => score({ ...all, frames: rows.map((r) => ({ ...r, frames: r.frames.slice(0, 1) })) }),
    /control failed/
  )
})
test('separates adjacent exact ties and positive near gaps through the boundary', () => {
  assert.deepEqual(
    adjacentGaps(
      [
        ['a', 0.81],
        ['b', 0.81],
        ['c', 0.8],
        ['d', 0.78]
      ],
      0.01
    ),
    { equal: 1, near: 1 }
  )
  assert.throws(
    () =>
      adjacentGaps(
        [
          ['a', 1],
          ['b', 2]
        ],
        0.01
      ),
    /Unsorted/
  )
  assert.throws(() => adjacentGaps([['a', null]], 0.01), /Missing/)
})
