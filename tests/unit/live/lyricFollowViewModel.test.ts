import {
  emptyLyricTrackingSessionSnapshot,
  type LyricTrackingSessionSnapshot
} from '../../../src/shared/lyricTracking/coordinator'
import { buildLyricFollowViewModel } from '../../../src/renderer/src/live/lyricFollowViewModel'
import { LYRIC_TRACKER_POLICY_VERSION } from '../../../src/shared/lyricTracking/tracker/types'

function session(
  partial: Partial<LyricTrackingSessionSnapshot> & {
    tracker?: LyricTrackingSessionSnapshot['tracker']
  }
): LyricTrackingSessionSnapshot {
  return {
    ...emptyLyricTrackingSessionSnapshot(1),
    health: 'ACTIVE',
    itemId: 'song-a-1',
    songId: 'a',
    serviceRunId: 'run-1',
    ...partial
  }
}

describe('buildLyricFollowViewModel (VRS-168)', () => {
  it('hides when health is OFF or suggestions disabled', () => {
    expect(buildLyricFollowViewModel(emptyLyricTrackingSessionSnapshot()).visible).toBe(false)
    expect(
      buildLyricFollowViewModel(
        session({
          tracker: {
            tMs: 1,
            mode: 'TRACKING',
            sourceRevision: 'r',
            occurrenceId: 'o1',
            slideId: 's1',
            lineId: 'l1',
            confidence: 0.9,
            dwellMs: 0,
            lastConfidentAnchor: null,
            transitionReason: null,
            evidenceSummary: { topContentScore: 0.9, candidateCount: 1, usedProvisional: false },
            predictedNext: [],
            policyVersion: LYRIC_TRACKER_POLICY_VERSION
          },
          followSuggestions: [
            {
              slideId: 's1',
              occurrenceId: 'o1',
              sectionLabel: 'Verse',
              occurrenceLabel: 'Verse #1',
              linePreview: 'Hello',
              score: 0.9,
              kind: 'current'
            }
          ]
        }),
        { suggestionsOnlyEnabled: false }
      ).visible
    ).toBe(false)
  })

  it('shows current highlight only while TRACKING', () => {
    const tracking = buildLyricFollowViewModel(
      session({
        tracker: {
          tMs: 1,
          mode: 'TRACKING',
          sourceRevision: 'r',
          occurrenceId: 'o1',
          slideId: 's1',
          lineId: 'l1',
          confidence: 0.9,
          dwellMs: 0,
          lastConfidentAnchor: {
            tMs: 1,
            occurrenceId: 'o1',
            slideId: 's1',
            lineId: 'l1',
            source: 'evidence',
            confidence: 0.9
          },
          transitionReason: 'enter_tracking',
          evidenceSummary: { topContentScore: 0.9, candidateCount: 1, usedProvisional: false },
          predictedNext: [],
          policyVersion: LYRIC_TRACKER_POLICY_VERSION
        },
        followSuggestions: [
          {
            slideId: 's1',
            occurrenceId: 'o1',
            sectionLabel: 'Verse',
            occurrenceLabel: 'Verse #1',
            linePreview: 'Amazing grace',
            score: 0.9,
            kind: 'current'
          }
        ]
      })
    )
    expect(tracking.visible).toBe(true)
    expect(tracking.showCurrentHighlight).toBe(true)
    expect(tracking.current?.slideId).toBe('s1')

    const reacquiring = buildLyricFollowViewModel(
      session({
        tracker: {
          tMs: 2,
          mode: 'REACQUIRING',
          sourceRevision: 'r',
          occurrenceId: null,
          slideId: null,
          lineId: null,
          confidence: 0.2,
          dwellMs: 0,
          lastConfidentAnchor: {
            tMs: 1,
            occurrenceId: 'o1',
            slideId: 's1',
            lineId: 'l1',
            source: 'evidence',
            confidence: 0.9
          },
          transitionReason: 'reacquiring',
          evidenceSummary: { topContentScore: 0, candidateCount: 0, usedProvisional: false },
          predictedNext: [],
          policyVersion: LYRIC_TRACKER_POLICY_VERSION
        },
        followSuggestions: [
          {
            slideId: 's1',
            occurrenceId: 'o1',
            sectionLabel: 'Verse',
            occurrenceLabel: 'Verse #1',
            linePreview: 'stale',
            score: 0.9,
            kind: 'current'
          }
        ]
      })
    )
    expect(reacquiring.showCurrentHighlight).toBe(false)
    expect(reacquiring.current).toBeNull()
    expect(reacquiring.modeLabel).toBe('Reacquiring')
  })
})
