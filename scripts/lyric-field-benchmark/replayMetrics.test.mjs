import assert from 'node:assert/strict'
import { test } from 'node:test'
import { replayDeck, scoreCues, scoreRecovery } from './replayMetrics.mjs'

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
  assert.equal(result.wrongCurrentDurationMs, 90)
  assert.equal(result.falseCueDurationMs, 60)
  assert.equal(result.negativeDurationMs, 170)
  assert.equal(result.labelledDurationMs, 200)
  assert.deepEqual(
    result.firstCorrect.map((s) => s.delayMs),
    [0, 0, null]
  )
})

test('a mid-song clip competes against every page in its arrangement', () => {
  const verse = { kind: 'lyric', occurrence: 'V1', slide: 'first', referenceText: 'Opening words' }
  const chorus = { kind: 'lyric', occurrence: 'C1', slide: 'second', referenceText: 'Later words' }
  const deck = replayDeck({ spans: [chorus], arrangement: [verse, chorus] })
  assert.deepEqual(
    deck.pages.map(([page]) => page.id),
    ['first', 'second']
  )
})

test('identical words on a different chorus occurrence still count as a position error', () => {
  const chorus = {
    kind: 'lyric',
    slide: 'C2',
    startMs: 40,
    endMs: 100,
    referenceText: 'Sing again'
  }
  const cue = [{ atMs: 40, current: 'C1' }]
  const arrangement = [{ ...chorus, slide: 'C1' }, chorus]
  const score = scoreCues([chorus], cue, arrangement)
  assert.equal(score.sameWordsOtherOccurrenceMs, 60)
  assert.equal(score.wrongCurrentDurationMs, 60)
  assert.equal(score.correctDurationMs, 0)
})

test('a correct cue before a jump earns no recovery credit until it matches the new position', () => {
  const recording = {
    jumpMs: 40,
    spans: [
      { kind: 'lyric', slide: 'first', startMs: 0, endMs: 40 },
      { kind: 'lyric', slide: 'last', startMs: 40, endMs: 100 }
    ]
  }
  const cue = [{ atMs: 5, current: 'first' }]
  assert.equal(scoreRecovery(recording, cue).firstCorrectAfterJumpMs, null)
  const recovery = scoreRecovery(recording, [...cue, { atMs: 65, current: 'last' }])
  assert.equal(recovery.firstCorrectAfterJumpMs, 25)
  assert.equal(recovery.correctDurationMs, 35)
  assert.equal(recovery.wrongCurrentDurationMs, 25)
})
