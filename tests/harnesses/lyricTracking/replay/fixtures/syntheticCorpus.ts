import { buildLyricsSlidesAndTracking } from '../../../../../src/shared/lyricTracking/buildLyricTrackingDocument'
import { buildOrderedLyricPositions } from '../orderedLines'
import type { LyricFollowingFixtureBundle, LyricFollowingFixtureCase } from '../types'
import { LYRIC_FOLLOWING_FIXTURE_VERSION, snapshotFromCommitted } from '../types'

const FIXED_UPDATED_AT = '2026-01-01T00:00:00.000Z'

function pos(
  caseId: string,
  lyrics: string,
  songId: string,
  lineIndex: number
): { lineId: string; slideId: string; occurrenceId: string } {
  const { document } = buildLyricsSlidesAndTracking({
    lyrics,
    idPrefix: 'replay',
    songId,
    songUpdatedAt: FIXED_UPDATED_AT
  })
  const ordered = buildOrderedLyricPositions(document)
  const hit = ordered[lineIndex]
  if (!hit) {
    throw new Error(`${caseId}: missing lineIndex ${lineIndex}`)
  }
  return {
    lineId: hit.lineId,
    slideId: hit.slideId,
    occurrenceId: hit.occurrenceId
  }
}

type PositionRef = ReturnType<typeof pos>

function caseFixture(
  id: string,
  description: string,
  scenarioClass: LyricFollowingFixtureCase['scenarioClass'],
  songId: string,
  lyrics: string,
  build: (
    p: (lineIndex: number) => PositionRef
  ) => Omit<LyricFollowingFixtureCase, 'id' | 'description' | 'scenarioClass' | 'song'>
): LyricFollowingFixtureCase {
  const bound = (lineIndex: number): PositionRef => pos(id, lyrics, songId, lineIndex)
  return {
    id,
    description,
    scenarioClass,
    song: { id: songId, lyrics, updatedAt: FIXED_UPDATED_AT },
    ...build(bound)
  }
}

const SIMPLE_LYRICS = `[verse]
Amazing grace how sweet the sound
That saved a wretch like me
[chorus]
How sweet the sound
How sweet the sound`

export function buildSyntheticCorpus(): LyricFollowingFixtureBundle {
  const cases: LyricFollowingFixtureCase[] = [
    caseFixture(
      'clean-progression',
      'Clean singing through verse then chorus',
      'clean_vocals',
      'song-clean',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('amazing grace how sweet') },
          { tMs: 500, snapshot: snapshotFromCommitted('amazing grace how sweet the sound') },
          { tMs: 1200, snapshot: snapshotFromCommitted('that saved a wretch like me') },
          { tMs: 2000, snapshot: snapshotFromCommitted('how sweet the sound') }
        ],
        groundTruth: [
          { startMs: 0, endMs: 1500, state: 'TRACKING', acceptable: [p(0), p(1)] },
          { startMs: 1500, endMs: 1900, state: 'TRACKING', acceptable: [p(2)] },
          { startMs: 1900, endMs: 2500, state: 'TRACKING', acceptable: [p(3)] }
        ]
      })
    ),
    caseFixture(
      'asr-substitutions',
      'Common ASR word substitutions still track',
      'asr_noise',
      'song-asr',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('amazing grace how sweet') },
          { tMs: 800, snapshot: snapshotFromCommitted('that saved a rich like me') }
        ],
        groundTruth: [
          { startMs: 0, endMs: 1000, state: 'TRACKING', acceptable: [p(0), p(1), p(2)] }
        ]
      })
    ),
    caseFixture(
      'repeated-chorus',
      'Second chorus occurrence after verse',
      'repeat',
      'song-repeat',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('how sweet the sound') },
          { tMs: 1000, snapshot: snapshotFromCommitted('that saved a wretch like me') },
          { tMs: 2000, snapshot: snapshotFromCommitted('how sweet the sound') }
        ],
        groundTruth: [
          { startMs: 0, endMs: 900, state: 'TRACKING', acceptable: [p(3)] },
          { startMs: 900, endMs: 1900, state: 'TRACKING', acceptable: [p(2)] },
          { startMs: 1900, endMs: 2500, state: 'TRACKING', acceptable: [p(3)] }
        ]
      })
    ),
    caseFixture(
      'skipped-verse',
      'Mid-song start on chorus lines',
      'skip',
      'song-skip',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [{ tMs: 0, snapshot: snapshotFromCommitted('how sweet the sound') }],
        groundTruth: [{ startMs: 0, endMs: 1000, state: 'TRACKING', acceptable: [p(3)] }]
      })
    ),
    caseFixture(
      'ad-lib',
      'Spontaneous phrase outside lyrics',
      'ad_lib',
      'song-adlib',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('how sweet the sound') },
          { tMs: 500, snapshot: snapshotFromCommitted('everybody sing with me now') }
        ],
        groundTruth: [
          { startMs: 0, endMs: 400, state: 'TRACKING', acceptable: [p(3)] },
          { startMs: 400, endMs: 900, state: 'AD_LIB', acceptable: [] }
        ]
      })
    ),
    caseFixture(
      'instrumental',
      'Silence during instrumental break',
      'instrumental',
      'song-instrumental',
      SIMPLE_LYRICS,
      () => ({
        transcriptEvents: [{ tMs: 0, snapshot: snapshotFromCommitted('') }],
        operatorEvents: [{ tMs: 0, type: 'silence_start' }],
        groundTruth: [{ startMs: 0, endMs: 1000, state: 'INSTRUMENTAL', acceptable: [] }]
      })
    ),
    caseFixture(
      'manual-jump',
      'Operator jump recovers tracking',
      'manual_jump',
      'song-jump',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('how sweet the sound') },
          { tMs: 1500, snapshot: snapshotFromCommitted('that saved a wretch like me') }
        ],
        operatorEvents: [{ tMs: 800, type: 'manual_jump', lineId: p(2).lineId }],
        groundTruth: [
          { startMs: 800, endMs: 1200, state: 'REACQUIRING', acceptable: [p(2)] },
          { startMs: 1200, endMs: 2000, state: 'TRACKING', acceptable: [p(2)] }
        ]
      })
    ),
    caseFixture(
      'wrong-song',
      'Unrelated transcript does not force a match',
      'wrong_song',
      'song-wrong',
      SIMPLE_LYRICS,
      () => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('holy holy holy lord god almighty') }
        ],
        groundTruth: [{ startMs: 0, endMs: 1000, state: 'UNCERTAIN', acceptable: [] }]
      })
    ),
    caseFixture(
      'global-reacquire',
      'Recovery after uncertainty',
      'reacquisition',
      'song-reacquire',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('') },
          { tMs: 500, snapshot: snapshotFromCommitted('how sweet the sound') }
        ],
        groundTruth: [
          { startMs: 0, endMs: 400, state: 'UNCERTAIN', acceptable: [] },
          { startMs: 400, endMs: 1200, state: 'REACQUIRING', acceptable: [p(3)] },
          { startMs: 1200, endMs: 2000, state: 'TRACKING', acceptable: [p(3)] }
        ]
      })
    ),
    caseFixture(
      'punctuation-case',
      'Case and punctuation differences',
      'normalization',
      'song-normalize',
      SIMPLE_LYRICS,
      (p) => ({
        transcriptEvents: [
          { tMs: 0, snapshot: snapshotFromCommitted('Amazing Grace, how sweet the SOUND!') }
        ],
        groundTruth: [{ startMs: 0, endMs: 1000, state: 'TRACKING', acceptable: [p(0), p(1)] }]
      })
    )
  ]

  return {
    version: LYRIC_FOLLOWING_FIXTURE_VERSION,
    provenance: {
      source: 'synthetic',
      description:
        'Licence-safe synthetic worship-style lyrics authored for VersAI benchmark fixtures. No private recordings or transcripts.',
      createdAt: FIXED_UPDATED_AT,
      licence: 'CC0-1.0 (fixture text)'
    },
    cases
  }
}
