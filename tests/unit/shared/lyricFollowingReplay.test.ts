import {
  buildSyntheticCorpus,
  createLexicalBaselineTracker,
  FixtureValidationError,
  parseFixtureBundle,
  replayFixtureCase,
  runLyricFollowingHarness,
  scoreCase,
  snapshotFromCommitted,
  stableStringify
} from '../../../src/shared/lyricTracking/replay'

describe('lyricFollowing replay harness (VRS-164)', () => {
  it('replays synthetic corpus without wall-clock delay', () => {
    const tracker = createLexicalBaselineTracker()
    const corpus = buildSyntheticCorpus()
    for (const fixtureCase of corpus.cases) {
      const result = replayFixtureCase(fixtureCase, tracker)
      expect(result.predictions.length).toBeGreaterThan(0)
    }
  })

  it('produces byte-stable JSON for identical configuration', () => {
    const first = runLyricFollowingHarness()
    const second = runLyricFollowingHarness()
    expect(first.json).toBe(second.json)
  })

  it('scores tracking intervals separately from abstention', () => {
    const corpus = buildSyntheticCorpus()
    const tracker = createLexicalBaselineTracker()
    const wrongSong = corpus.cases.find((c) => c.id === 'wrong-song')!
    const replay = replayFixtureCase(wrongSong, tracker)
    const metrics = scoreCase(wrongSong.id, replay.predictions, wrongSong.groundTruth)
    expect(metrics.abstentionRate).toBeGreaterThan(0)
  })

  it('rejects invalid fixtures with non-monotonic timestamps', () => {
    const corpus = buildSyntheticCorpus()
    const broken = {
      ...corpus,
      cases: [
        {
          ...corpus.cases[0]!,
          transcriptEvents: [
            { tMs: 1000, snapshot: snapshotFromCommitted('a') },
            { tMs: 500, snapshot: snapshotFromCommitted('b') }
          ]
        }
      ]
    }
    expect(() => parseFixtureBundle(broken)).toThrow(FixtureValidationError)
  })

  it('rejects TRACKING intervals without acceptable positions', () => {
    const corpus = buildSyntheticCorpus()
    const broken = {
      ...corpus,
      cases: [
        {
          ...corpus.cases[0]!,
          groundTruth: [{ startMs: 0, endMs: 1000, state: 'TRACKING', acceptable: [] }]
        }
      ]
    }
    expect(() => parseFixtureBundle(broken)).toThrow(FixtureValidationError)
  })

  it('handles tied timestamps deterministically (operator before transcript)', () => {
    const corpus = buildSyntheticCorpus()
    const tracker = createLexicalBaselineTracker()
    const jump = corpus.cases.find((c) => c.id === 'manual-jump')!
    const first = replayFixtureCase(jump, tracker)
    const second = replayFixtureCase(jump, createLexicalBaselineTracker())
    expect(first.predictions.map((p) => p.lineId)).toEqual(second.predictions.map((p) => p.lineId))
  })

  it('covers required corpus categories', () => {
    const ids = buildSyntheticCorpus().cases.map((c) => c.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'clean-progression',
        'asr-substitutions',
        'repeated-chorus',
        'skipped-verse',
        'ad-lib',
        'instrumental',
        'manual-jump',
        'wrong-song',
        'global-reacquire',
        'punctuation-case'
      ])
    )
  })

  it('report JSON sorts keys for stable diffs', () => {
    const report = runLyricFollowingHarness()
    const reparsed = JSON.parse(report.json)
    expect(stableStringify(reparsed)).toBe(report.json)
  })
})
