import { buildLyricsSlidesAndTracking } from '../../../src/shared/lyricTracking'
import { createLexicalEvidenceMatcher } from '../../../src/shared/lyricTracking/evidence'
import {
  createAdaptiveLyricTracker,
  DEFAULT_LYRIC_TRACKER_POLICY
} from '../../../src/shared/lyricTracking/tracker'
import { runLyricFollowingHarness } from '../../../tests/harnesses/lyricTracking/replay'

const LYRICS = `[verse]
Amazing grace how sweet the sound
That saved a wretch like me
[chorus]
How sweet the sound
[verse]
I once was lost
[chorus]
How sweet the sound`

function buildDoc(lyrics = LYRICS): ReturnType<typeof buildLyricsSlidesAndTracking> {
  return buildLyricsSlidesAndTracking({
    lyrics,
    idPrefix: 'trk',
    songId: 'song-trk',
    songUpdatedAt: '2026-01-01T00:00:00.000Z'
  })
}

describe('adaptiveLyricTracker (VRS-166)', () => {
  it('maps the same command sequence to byte-stable snapshots', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const run = (): string => {
      const tracker = createAdaptiveLyricTracker()
      tracker.bindDocument(document)
      tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })
      const evidence = matcher.match(
        { committedText: 'amazing grace how sweet the sound' },
        document,
        { mode: 'global' }
      )
      tracker.apply({ type: 'evidence', tMs: 100, evidence })
      tracker.apply({ type: 'evidence', tMs: 600, evidence })
      return JSON.stringify(tracker.getSnapshot())
    }
    expect(run()).toBe(run())
  })

  it('covers mode transitions for tracking, ad-lib, instrumental, uncertain, reacquiring', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({ minDwellMs: 0 })
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })

    const good = matcher.match({ committedText: 'amazing grace how sweet the sound' }, document, {
      mode: 'global'
    })
    expect(tracker.apply({ type: 'evidence', tMs: 100, evidence: good }).snapshot.mode).toBe(
      'TRACKING'
    )

    const weak = matcher.match({ committedText: 'everybody sing with me now' }, document, {
      mode: 'global'
    })
    expect(tracker.apply({ type: 'evidence', tMs: 200, evidence: weak }).snapshot.mode).toBe(
      'AD_LIB'
    )
    expect(tracker.getSnapshot().lastConfidentAnchor).not.toBeNull()
    expect(tracker.getSnapshot().lineId).toBeNull()

    expect(tracker.apply({ type: 'silence_start', tMs: 300 }).snapshot.mode).toBe('INSTRUMENTAL')
    expect(tracker.apply({ type: 'silence_end', tMs: 400 }).snapshot.mode).toBe('REACQUIRING')

    expect(tracker.apply({ type: 'evidence', tMs: 500, evidence: [] }).snapshot.mode).toBe(
      'UNCERTAIN'
    )
  })

  it('resolves repeated choruses using occurrence priors not arbitrary matcher order', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({
      minDwellMs: 0,
      repeatPrior: 0.2,
      anchorExpiryMs: 100
    })
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })

    const firstChorus = Object.values(document.linesById).find(
      (l) => l.displayText === 'How sweet the sound'
    )!
    const chorusEvidence = matcher.match({ committedText: 'how sweet the sound' }, document, {
      mode: 'global'
    })

    tracker.apply({
      type: 'manual_anchor',
      tMs: 50,
      lineId: firstChorus.id
    })
    expect(tracker.getSnapshot().occurrenceId).toBe(firstChorus.occurrenceId)

    // After anchor expiry, advance through verse 2 then re-match chorus text.
    const verse2 = matcher.match({ committedText: 'i once was lost' }, document, {
      mode: 'global'
    })
    tracker.apply({ type: 'evidence', tMs: 200, evidence: verse2 })
    expect(tracker.getSnapshot().occurrenceId).toBe(verse2[0]?.occurrenceId)

    const after = tracker.apply({ type: 'evidence', tMs: 800, evidence: chorusEvidence })
    const chorusOccs = document.occurrences.filter((o) => o.type === 'chorus')
    expect(chorusOccs.length).toBe(2)
    expect(after.snapshot.mode).toBe('TRACKING')
    expect(after.snapshot.occurrenceId).toBe(chorusOccs[1]?.id)
  })

  it('manual anchors supersede AI state and expire by policy window', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({
      minDwellMs: 0,
      anchorExpiryMs: 500,
      anchorIncumbencyBoost: 0.5
    })
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })

    const line = Object.values(document.linesById).find((l) => l.displayText.includes('wretch'))!
    tracker.apply({ type: 'manual_anchor', tMs: 100, lineId: line.id })
    expect(tracker.getSnapshot().lineId).toBe(line.id)
    expect(tracker.getSnapshot().transitionReason).toBe('manual_anchor')

    const conflicting = matcher.match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global' }
    )
    const held = tracker.apply({ type: 'evidence', tMs: 200, evidence: conflicting })
    expect(held.snapshot.lastConfidentAnchor?.source).toBe('manual')
    expect(held.snapshot.lineId).toBe(line.id)

    const later = tracker.apply({ type: 'evidence', tMs: 900, evidence: conflicting })
    expect(later.snapshot.mode).toBe('TRACKING')
  })

  it('ignores out-of-order timestamps without rewinding the clock', () => {
    const { document } = buildDoc()
    const tracker = createAdaptiveLyricTracker()
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 100, sourceRevision: document.sourceRevision })
    const ignored = tracker.apply({ type: 'silence_start', tMs: 50 })
    expect(ignored.snapshot.transitionReason).toBe('ignored_out_of_order')
    expect(ignored.snapshot.mode).toBe('IDLE')
    expect(ignored.snapshot.tMs).toBe(100)

    const stillIgnored = tracker.apply({ type: 'silence_start', tMs: 75 })
    expect(stillIgnored.snapshot.transitionReason).toBe('ignored_out_of_order')
    expect(stillIgnored.snapshot.mode).toBe('IDLE')
    expect(stillIgnored.snapshot.tMs).toBe(100)
  })

  it('reacquires into TRACKING from REACQUIRING with strong global evidence', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({ minDwellMs: 0 })
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })
    tracker.apply({ type: 'silence_start', tMs: 10 })
    const reacquiring = tracker.apply({ type: 'silence_end', tMs: 20 })
    expect(reacquiring.snapshot.mode).toBe('REACQUIRING')

    const evidence = matcher.match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global' }
    )
    const result = tracker.apply({ type: 'evidence', tMs: 30, evidence })
    expect(result.snapshot.mode).toBe('TRACKING')
    expect(result.transition?.reason).toBe('reacquired')
    expect(result.snapshot.lineId).toBeTruthy()
  })

  it('uses the higher score to reacquire after a break', () => {
    const { document } = buildDoc()
    const tracker = createAdaptiveLyricTracker({
      enterTrackingScore: 0.4,
      reacquireEnterScore: 0.45
    })
    tracker.bindDocument(document)
    tracker.apply({ type: 'silence_start', tMs: 10 })
    tracker.apply({ type: 'silence_end', tMs: 20 })
    const [candidate] = createLexicalEvidenceMatcher().match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global' }
    )
    expect(
      tracker.apply({
        type: 'evidence',
        tMs: 30,
        evidence: [{ ...candidate!, contentScore: 0.42 }]
      }).snapshot.mode
    ).toBe('REACQUIRING')
    expect(
      tracker.apply({
        type: 'evidence',
        tMs: 40,
        evidence: [{ ...candidate!, contentScore: 0.46 }]
      }).snapshot.mode
    ).toBe('TRACKING')
  })

  it('manual anchors hold lineId until expiry then allow movement', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({
      minDwellMs: 0,
      anchorExpiryMs: 500
    })
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })

    const line = Object.values(document.linesById).find((l) => l.displayText.includes('wretch'))!
    tracker.apply({ type: 'manual_anchor', tMs: 100, lineId: line.id })
    expect(tracker.getSnapshot().lineId).toBe(line.id)

    const conflicting = matcher.match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global' }
    )
    const held = tracker.apply({ type: 'evidence', tMs: 200, evidence: conflicting })
    expect(held.snapshot.lineId).toBe(line.id)
    expect(held.snapshot.lastConfidentAnchor?.source).toBe('manual')

    const later = tracker.apply({ type: 'evidence', tMs: 900, evidence: conflicting })
    expect(later.snapshot.mode).toBe('TRACKING')
    expect(later.snapshot.lineId).not.toBe(line.id)
  })

  it('bounds history during a simulated long session', () => {
    const { document } = buildDoc()
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({ maxHistoryEvents: 32, minDwellMs: 0 })
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })

    const evidence = matcher.match(
      { committedText: 'amazing grace how sweet the sound' },
      document,
      { mode: 'global' }
    )

    for (let i = 0; i < 200; i += 1) {
      if (i % 5 === 0) {
        tracker.apply({ type: 'silence_start', tMs: i * 10 + 1 })
        tracker.apply({ type: 'silence_end', tMs: i * 10 + 2 })
      }
      tracker.apply({ type: 'evidence', tMs: i * 10 + 3, evidence })
    }

    expect(tracker.getHistory().length).toBeLessThanOrEqual(32)
    expect(tracker.getSnapshot().predictedNext.length).toBeLessThanOrEqual(
      DEFAULT_LYRIC_TRACKER_POLICY.maxPredictedNext
    )
  })

  it('cannot mutate document or expose presentation side effects', () => {
    const { document } = buildDoc()
    const before = JSON.stringify(document)
    const tracker = createAdaptiveLyricTracker()
    tracker.bindDocument(document)
    tracker.apply({ type: 'reset', tMs: 0, sourceRevision: document.sourceRevision })
    tracker.apply({ type: 'end_song', tMs: 10 })
    expect(JSON.stringify(document)).toBe(before)
    expect(tracker.getSnapshot().mode).toBe('IDLE')
  })

  it('adaptive harness tracker runs corpus without crashing', () => {
    const result = runLyricFollowingHarness({ trackerId: 'adaptive-tracker-v1' })
    expect(result.report.configuration.trackerId).toBe('adaptive-tracker-v1')
    expect(result.report.metrics.length).toBeGreaterThan(0)
  })
})
