import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scoreCues } from './replayMetrics.mjs'

test('scores page changes within a verse, misses, overlapping cues and unknown gaps', () => {
  const spans = [
    { kind: 'spoken', startMs: 0, endMs: 100 },
    { kind: 'unverified', startMs: 100, endMs: 150 },
    { kind: 'lyric', slide: 'first', startMs: 150, endMs: 210 },
    { kind: 'lyric', slide: 'second', startMs: 210, endMs: 300 },
    { kind: 'lyric', slide: 'third', startMs: 300, endMs: 350 },
    { kind: 'instrumental', startMs: 350, endMs: 420 }
  ]
  const events = [
    { atMs: 10, current: 'first' },
    { atMs: 50, current: null },
    { atMs: 110, early: 'first' },
    { atMs: 170, current: 'first', early: 'first' },
    { atMs: 200, current: 'first', early: 'second' },
    { atMs: 250, current: 'second' },
    { atMs: 370, current: null }
  ]
  const result = scoreCues(spans, events)
  assert.equal(result.earlyOutsideLabel, 1)
  assert.equal(result.correctDurationMs, 150)
  assert.equal(result.currentCorrectDurationMs, 90)
  assert.equal(result.falseCueDurationMs, 60)
  assert.equal(result.negativeDurationMs, 170)
  assert.equal(result.labelledDurationMs, 200)
  assert.deepEqual(
    result.firstCorrect.map((s) => s.delayMs),
    [0, 0, null]
  )
})
