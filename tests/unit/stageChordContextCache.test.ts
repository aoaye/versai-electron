import {
  applyLyricTrackingSnapshotToStageChordCache,
  clearStageChordContextCache,
  getStageChordContextCache
} from '../../src/renderer/src/outputs/stageChordContextCache'
import { emptyLyricTrackingSessionSnapshot } from '../../src/shared/lyricTracking/coordinator'
import type { LyricTrackingDocument } from '../../src/shared/lyricTracking/types'
import { LYRIC_TRACKER_POLICY_VERSION } from '../../src/shared/lyricTracking/tracker/types'

function doc(slideId: string): LyricTrackingDocument {
  return {
    version: 1,
    songId: 's1',
    sourceRevision: 'rev-1',
    sectionDefinitions: [],
    occurrences: [],
    slides: [
      {
        slideId,
        occurrenceId: 'occ-1',
        lineIds: ['L1']
      }
    ],
    linesById: {},
    slidesById: {
      [slideId]: { slideId, occurrenceId: 'occ-1', lineIds: ['L1'] }
    },
    definitionsById: {},
    occurrencesById: {}
  }
}

describe('stageChordContextCache (VRS-183)', () => {
  beforeEach(() => {
    clearStageChordContextCache()
  })

  it('replaces tracking document on same-revision rebind with new slide map', () => {
    const first = {
      ...emptyLyricTrackingSessionSnapshot(1),
      health: 'ACTIVE' as const,
      songId: 's1',
      sourceRevision: 'rev-1',
      document: doc('slide-a'),
      policyVersion: LYRIC_TRACKER_POLICY_VERSION
    }
    applyLyricTrackingSnapshotToStageChordCache(first)
    expect(getStageChordContextCache().lyricTracking?.slides[0]?.slideId).toBe('slide-a')

    applyLyricTrackingSnapshotToStageChordCache({
      ...first,
      document: doc('slide-b'),
      updatedAtMs: 2
    })
    expect(getStageChordContextCache().lyricTracking?.slides[0]?.slideId).toBe('slide-b')
  })

  it('keeps prior document when snapshot omits document (ASR thrift)', () => {
    applyLyricTrackingSnapshotToStageChordCache({
      ...emptyLyricTrackingSessionSnapshot(1),
      health: 'ACTIVE',
      songId: 's1',
      sourceRevision: 'rev-1',
      document: doc('slide-a'),
      policyVersion: LYRIC_TRACKER_POLICY_VERSION
    })
    applyLyricTrackingSnapshotToStageChordCache({
      ...emptyLyricTrackingSessionSnapshot(2),
      health: 'ACTIVE',
      songId: 's1',
      sourceRevision: 'rev-1',
      document: undefined,
      followSuggestions: [],
      policyVersion: LYRIC_TRACKER_POLICY_VERSION
    })
    expect(getStageChordContextCache().lyricTracking?.slides[0]?.slideId).toBe('slide-a')
  })
})
