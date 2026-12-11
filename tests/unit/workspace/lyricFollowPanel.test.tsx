import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LyricFollowPanel } from '../../../src/renderer/src/components/workspace/LyricFollowPanel'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { LYRIC_TRACKER_POLICY_VERSION } from '../../../src/shared/lyricTracking/tracker/types'
import type { LyricTrackingSessionSnapshot } from '../../../src/shared/lyricTracking/coordinator'

const snapshot: LyricTrackingSessionSnapshot = {
  health: 'ACTIVE',
  serviceRunId: 'run-1',
  itemId: 'song-a-1',
  songId: 'a',
  sourceRevision: 'rev',
  document: null,
  lastError: null,
  policyVersion: LYRIC_TRACKER_POLICY_VERSION,
  updatedAtMs: 10,
  followSuggestions: [
    {
      slideId: 'slide-1',
      occurrenceId: 'occ-1',
      sectionLabel: 'Verse',
      occurrenceLabel: 'Verse #1',
      linePreview: 'Amazing grace',
      score: 0.9,
      kind: 'current'
    },
    {
      slideId: 'slide-2',
      occurrenceId: 'occ-2',
      sectionLabel: 'Chorus',
      occurrenceLabel: 'Chorus #1',
      linePreview: 'How sweet the sound',
      score: 0.5,
      kind: 'alternative'
    }
  ],
  tracker: {
    tMs: 10,
    mode: 'TRACKING',
    sourceRevision: 'rev',
    occurrenceId: 'occ-1',
    slideId: 'slide-1',
    lineId: 'line-1',
    confidence: 0.9,
    dwellMs: 0,
    lastConfidentAnchor: {
      tMs: 10,
      occurrenceId: 'occ-1',
      slideId: 'slide-1',
      lineId: 'line-1',
      source: 'evidence',
      confidence: 0.9
    },
    transitionReason: 'enter_tracking',
    evidenceSummary: { topContentScore: 0.9, candidateCount: 1, usedProvisional: false },
    predictedNext: [{ occurrenceId: 'occ-2', score: 0.5 }],
    policyVersion: LYRIC_TRACKER_POLICY_VERSION
  }
}

let mockSnapshot = snapshot
jest.mock('../../../src/renderer/src/hooks/useLyricTrackingSession', () => ({
  useLyricTrackingSession: () => mockSnapshot
}))

describe('LyricFollowPanel (VRS-168)', () => {
  const manualAnchor = jest.fn(async () => ({ success: true, data: snapshot }))
  const recordOperatorCue = jest.fn(async () => ({ success: true }))

  beforeEach(() => {
    mockSnapshot = snapshot
    manualAnchor.mockClear()
    recordOperatorCue.mockClear()
    act(() => {
      useSettingsStore.setState({ automationLevel: 'suggestions_only', audioCaptureEnabled: true })
      usePresentationStore.setState({
        activeSlideId: 'preview-keep',
        liveSlideId: 'live-keep',
        liveSlides: [
          { id: 'slide-1', text: 'Amazing grace' },
          { id: 'slide-2', text: 'How sweet the sound' }
        ]
      })
    })
    ;(window as unknown as { api: unknown }).api = {
      lyricTracking: { manualAnchor, recordOperatorCue }
    }
  })

  it('snapshot updates do not change Preview or Live', () => {
    render(<LyricFollowPanel />)
    expect(usePresentationStore.getState().activeSlideId).toBe('preview-keep')
    expect(usePresentationStore.getState().liveSlideId).toBe('live-keep')
    // Re-render with same mock snapshot (flood surrogate)
    render(<LyricFollowPanel />)
    expect(usePresentationStore.getState().activeSlideId).toBe('preview-keep')
    expect(usePresentationStore.getState().liveSlideId).toBe('live-keep')
  })

  it('cues Preview without changing Live', async () => {
    const user = userEvent.setup()
    render(<LyricFollowPanel />)
    await user.click(screen.getByTestId('lyric-follow-cue-current'))
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-1')
    expect(usePresentationStore.getState().liveSlideId).toBe('live-keep')
    expect(recordOperatorCue).toHaveBeenCalledWith({ slideId: 'slide-1' })
  })

  it('labels the early cue and stages it only when requested', async () => {
    const user = userEvent.setup()
    const predicted = snapshot.followSuggestions[1]!
    mockSnapshot = {
      ...snapshot,
      followSuggestions: [
        snapshot.followSuggestions[0]!,
        { ...predicted, kind: 'early' },
        predicted
      ]
    }
    render(<LyricFollowPanel />)
    expect(screen.getByText('Likely next · Chorus #1')).toBeInTheDocument()
    expect(usePresentationStore.getState().activeSlideId).toBe('preview-keep')
    await user.click(screen.getByTestId('lyric-follow-cue-slide-2'))
    expect(usePresentationStore.getState().activeSlideId).toBe('slide-2')
    expect(usePresentationStore.getState().liveSlideId).toBe('live-keep')
  })

  it('re-anchors via IPC without changing Preview or Live', async () => {
    const user = userEvent.setup()
    render(<LyricFollowPanel />)
    const previewBefore = usePresentationStore.getState().activeSlideId
    await user.click(screen.getByTestId('lyric-follow-reanchor-current'))
    expect(manualAnchor).toHaveBeenCalledWith({
      slideId: 'slide-1',
      sourceRevision: 'rev',
      occurrenceId: 'occ-1'
    })
    expect(usePresentationStore.getState().activeSlideId).toBe(previewBefore)
    expect(usePresentationStore.getState().liveSlideId).toBe('live-keep')
  })

  it('collapse does not call unbind', async () => {
    const unbindLiveSong = jest.fn()
    ;(window as unknown as { api: unknown }).api = {
      lyricTracking: { manualAnchor, unbindLiveSong, recordOperatorCue }
    }
    const user = userEvent.setup()
    render(<LyricFollowPanel />)
    await user.click(screen.getByTestId('lyric-follow-collapse'))
    expect(screen.queryByTestId('lyric-follow-current')).toBeNull()
    expect(screen.getByTestId('lyric-follow-panel')).toBeInTheDocument()
    expect(manualAnchor).not.toHaveBeenCalled()
    expect(unbindLiveSong).not.toHaveBeenCalled()
  })
})
