import {
  MUSICAL_SECTION_EVIDENCE_VERSION,
  MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL,
  MUSICAL_SECTION_STRATEGY,
  createSafeMusicalSectionEvidenceProvider,
  isMusicalSectionStrategySelected,
  noopMusicalSectionEvidenceProvider,
  sanitizeMusicalSectionEvidence,
  type MusicalSectionEvidence,
  type MusicalSectionEvidenceProvider
} from '../../../src/shared/lyricTracking/evidence'
import { evaluateMusicalSectionProviderGates } from '../../../tests/harnesses/lyricTracking/evidence/evaluateMusicalSectionProviderGates'
import { createLexicalEvidenceMatcher } from '../../../src/shared/lyricTracking/evidence'
import { createAdaptiveLyricTracker } from '../../../src/shared/lyricTracking/tracker/adaptiveLyricTracker'
import { buildLyricsSlidesAndTracking } from '../../../src/shared/lyricTracking/buildLyricTrackingDocument'

const LYRICS = `[verse]\nAmazing grace how sweet the sound\nThat saved a wretch like me`

function makeRow(overrides?: Partial<MusicalSectionEvidence>): MusicalSectionEvidence {
  return {
    tMs: 100,
    kind: 'continuity',
    confidence: 0.8,
    latencyMs: 1,
    featureVersion: 'test',
    policyVersion: MUSICAL_SECTION_EVIDENCE_VERSION,
    audioInterval: { startMs: 0, endMs: 500 },
    source: 'test',
    ...overrides
  }
}

describe('musical section evidence (VRS-319)', () => {
  it('records measured REJECT and retains VAD-only path', () => {
    expect(MUSICAL_SECTION_STRATEGY.decision).toBe('reject')
    expect(MUSICAL_SECTION_STRATEGY.retainedPath).toBe('vad_only')
    expect(MUSICAL_SECTION_STRATEGY.sourceTicket).toBe('VRS-319')
    expect(MUSICAL_SECTION_STRATEGY.evidenceDesignation).toBe('corpus-unavailable-reject')
    expect(MUSICAL_SECTION_STRATEGY.approvedProviders).toEqual([])
    expect(isMusicalSectionStrategySelected()).toBe(false)
  })

  it('fail-closed gate evaluation never SELECT on empty corpus', () => {
    const evaluation = evaluateMusicalSectionProviderGates({
      developmentCaseCount: 0,
      heldOutCaseCount: 0,
      packagedProfileCount: 0,
      approvedProviders: ['essentia.js'],
      selectAllowedByGates: false
    })
    expect(evaluation.decision).toBe('reject')
    expect(evaluation.approvedProviders).toEqual([])
    expect(evaluation.metrics.corpusMinimumsMet).toBe(false)
  })

  it('no-op provider is disabled and empty', () => {
    expect(noopMusicalSectionEvidenceProvider.isEnabled()).toBe(false)
    expect(noopMusicalSectionEvidenceProvider.poll(0)).toEqual([])
  })

  it('sanitizes overflow and invalid intervals', () => {
    const rows = Array.from({ length: MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL + 5 }, (_, i) =>
      makeRow({ tMs: i })
    )
    rows.push(makeRow({ audioInterval: { startMs: 10, endMs: 5 } }))
    const sanitized = sanitizeMusicalSectionEvidence(rows)
    expect(sanitized).toHaveLength(MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL)
  })

  it('safe wrapper swallows provider throws', () => {
    const throwing: MusicalSectionEvidenceProvider = {
      isEnabled: () => true,
      reset: () => {
        throw new Error('reset boom')
      },
      poll: () => {
        throw new Error('poll boom')
      }
    }
    const safe = createSafeMusicalSectionEvidenceProvider(throwing)
    expect(safe.isEnabled()).toBe(true)
    expect(safe.poll(10)).toEqual([])
    expect(() => safe.reset()).not.toThrow()
  })
})

describe('adaptive tracker musical provider safety (VRS-319)', () => {
  it('VAD instrumental path is unchanged with default no-op provider', () => {
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-1',
      songId: 's',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const matcher = createLexicalEvidenceMatcher()
    const tracker = createAdaptiveLyricTracker({ minDwellMs: 0 })
    tracker.bindDocument(document)
    tracker.apply({
      type: 'reset',
      tMs: 0,
      sourceRevision: document.sourceRevision
    })
    const good = matcher.match({ committedText: 'amazing grace how sweet the sound' }, document, {
      mode: 'global'
    })
    expect(tracker.apply({ type: 'evidence', tMs: 100, evidence: good }).snapshot.mode).toBe(
      'TRACKING'
    )
    expect(tracker.apply({ type: 'silence_start', tMs: 200 }).snapshot.mode).toBe('INSTRUMENTAL')
    expect(tracker.apply({ type: 'silence_end', tMs: 300 }).snapshot.mode).toBe('REACQUIRING')
  })

  it('throwing musical provider cannot break silence transitions', () => {
    const { document } = buildLyricsSlidesAndTracking({
      lyrics: LYRICS,
      idPrefix: 'song-1',
      songId: 's',
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const matcher = createLexicalEvidenceMatcher()
    const throwing: MusicalSectionEvidenceProvider = {
      isEnabled: () => true,
      reset: () => {},
      poll: () => {
        throw new Error('poll boom')
      }
    }
    const tracker = createAdaptiveLyricTracker({ minDwellMs: 0 }, { musicalProvider: throwing })
    tracker.bindDocument(document)
    tracker.apply({
      type: 'reset',
      tMs: 0,
      sourceRevision: document.sourceRevision
    })
    const good = matcher.match({ committedText: 'amazing grace how sweet the sound' }, document, {
      mode: 'global'
    })
    expect(tracker.apply({ type: 'evidence', tMs: 100, evidence: good }).snapshot.mode).toBe(
      'TRACKING'
    )
    expect(tracker.apply({ type: 'silence_start', tMs: 200 }).snapshot.mode).toBe('INSTRUMENTAL')
    expect(tracker.getMusicalProvider().poll(200)).toEqual([])
  })

  it('overflowing musical provider is truncated and ignored under REJECT', () => {
    const flooding: MusicalSectionEvidenceProvider = {
      isEnabled: () => true,
      reset: () => {},
      poll: () => Array.from({ length: 40 }, (_, i) => makeRow({ tMs: i, kind: 'section_change' }))
    }
    const tracker = createAdaptiveLyricTracker(undefined, { musicalProvider: flooding })
    const rows = tracker.pollMusicalEvidence(50)
    expect(rows.length).toBeLessThanOrEqual(MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL)
    expect(tracker.getSnapshot().mode).toBe('IDLE')
  })
})
