/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import {
  executeFollowAlongAdvance,
  useScriptureFollowAlong
} from '../../../src/renderer/src/hooks/useScriptureFollowAlong'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useScriptureHistoryStore } from '../../../src/renderer/src/stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import {
  emptyStabilizedSnapshot,
  type StabilizedTranscriptSnapshot
} from '../../../src/shared/transcriptStabilization'
import type { ProjectSlide } from '../../../src/shared/types'

function makeScripture(id: string, ref: string, text = 'Sample text'): ProjectSlide {
  return {
    id,
    text,
    contentKind: 'scripture',
    scripture: { arrangement: 'stacked', primary: { reference: ref, text, label: 'KJV' } }
  }
}

describe('executeFollowAlongAdvance', () => {
  const v1 = makeScripture('scripture-KJV-11-18-21', '1 Kings 18:21', 'Verse 21')
  const v2 = makeScripture('scripture-KJV-11-18-22', '1 Kings 18:22', 'Verse 22')

  beforeEach(() => {
    useOutputStore.setState({ isFrozen: false, outputMode: 'live' })
    useSettingsStore.setState({ scriptureFollowAlongMode: 'auto-advance' })
    usePresentationStore.setState({
      liveSlides: [v1, v2],
      liveSlideId: v1.id,
      activeSlideId: v1.id,
      loop: true,
      transientPreviewSlides: []
    })
    useScriptureHistoryStore.getState().reset()
  })

  it('pre-stages N+1 in Preview without changing Live', async () => {
    const didAdvance = await executeFollowAlongAdvance({
      mode: 'pre-stage',
      currentSlides: [v1, v2],
      currentIndex: 0,
      currentSlide: v1,
      fetchedNext: null
    })
    expect(didAdvance).toBe(true)
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)
    expect(usePresentationStore.getState().activeSlideId).toBe(v2.id)
    expect(useScriptureHistoryStore.getState().preStagedNextRef).toBe('1 Kings 18:22')
  })

  it('auto-advances Live within a multi-slide deck and blocks when frozen, blacked out, logo, or cleared', async () => {
    for (const blocked of [
      { isFrozen: true, outputMode: 'live' as const },
      { isFrozen: false, outputMode: 'blackout' as const },
      { isFrozen: false, outputMode: 'clear' as const },
      { isFrozen: false, outputMode: 'logo' as const }
    ]) {
      useOutputStore.setState(blocked)
      const ok = await executeFollowAlongAdvance({
        mode: 'auto-advance',
        currentSlides: [v1, v2],
        currentIndex: 0,
        currentSlide: v1,
        fetchedNext: null
      })
      expect(ok).toBe(false)
      expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)
    }

    useOutputStore.setState({ isFrozen: false, outputMode: 'live' })
    const ok = await executeFollowAlongAdvance({
      mode: 'auto-advance',
      currentSlides: [v1, v2],
      currentIndex: 0,
      currentSlide: v1,
      fetchedNext: null
    })
    expect(ok).toBe(true)
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
  })

  it('never wraps around to slide 1 at the end of a deck when loop is true and fetchedNext is null', async () => {
    usePresentationStore.setState({ liveSlides: [v1, v2], liveSlideId: v2.id, loop: true })
    const ok = await executeFollowAlongAdvance({
      mode: 'auto-advance',
      currentSlides: [v1, v2],
      currentIndex: 1,
      currentSlide: v2,
      fetchedNext: null
    })
    expect(ok).toBe(false)
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
  })

  it('fetches/builds N+1 on single-verse advance and aborts cleanly if operator navigated away mid-flight', async () => {
    usePresentationStore.setState({ liveSlides: [v1], liveSlideId: v1.id, loop: true })
    const fetchedNext = {
      verse: {
        id: 'KJV-11-18-22',
        translationId: 'KJV',
        bookNumber: 11,
        bookName: '1 Kings',
        bookAbbreviation: '1Kgs',
        chapter: 18,
        verse: 22,
        text: 'Then said Elijah unto the people'
      },
      referenceLabel: '1 Kings 18:22'
    }

    // Happy path: single-verse slide advances live to fetched N+1
    const ok = await executeFollowAlongAdvance({
      mode: 'auto-advance',
      currentSlides: [v1],
      currentIndex: 0,
      currentSlide: v1,
      fetchedNext
    })
    expect(ok).toBe(true)
    expect(usePresentationStore.getState().liveSlideId).toBe('scripture-KJV-11-18-22')

    // Stale async race: liveSlideId already moved away before advance completes -> must abort
    usePresentationStore.setState({ liveSlides: [v2], liveSlideId: v2.id })
    const stale = await executeFollowAlongAdvance({
      mode: 'auto-advance',
      currentSlides: [v1],
      currentIndex: 0,
      currentSlide: v1,
      fetchedNext
    })
    expect(stale).toBe(false)
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
  })
})

describe('useScriptureFollowAlong hook', () => {
  const v1 = makeScripture(
    'scripture-KJV-11-18-21',
    '1 Kings 18:21',
    'How long halt ye between two opinions if the Lord be God follow him'
  )
  const v2 = makeScripture(
    'scripture-KJV-11-18-22',
    '1 Kings 18:22',
    'Then said Elijah unto the people I even I only remain a prophet'
  )

  let originalApi: typeof window.api

  beforeEach(() => {
    originalApi = window.api
    useOutputStore.setState({ isFrozen: false, outputMode: 'live' })
    useServiceFlowStore.setState({ items: [], liveId: '', activeId: '' })
    usePresentationStore.setState({
      liveSlides: [v1, v2],
      liveSlideId: v1.id,
      activeSlideId: v1.id,
      loop: true,
      transientPreviewSlides: []
    })
    useScriptureHistoryStore.getState().reset()
  })

  afterEach(() => {
    Object.assign(window, { api: originalApi })
    jest.restoreAllMocks()
  })

  it('does not subscribe to onStabilized when mode is off or audioCaptureEnabled is false', () => {
    const onStabilized = jest.fn(() => jest.fn())
    Object.assign(window, {
      api: { ...originalApi, transcription: { onStabilized } }
    })

    useSettingsStore.setState({ scriptureFollowAlongMode: 'off', audioCaptureEnabled: true })
    const { rerender, unmount } = renderHook(() => useScriptureFollowAlong())
    expect(onStabilized).not.toHaveBeenCalled()

    act(() => {
      useSettingsStore.setState({
        scriptureFollowAlongMode: 'auto-advance',
        audioCaptureEnabled: false
      })
    })
    rerender()
    expect(onStabilized).not.toHaveBeenCalled()
    unmount()
  })

  it('subscribes and auto-advances on stabilized transcript, and suppresses when a live song is active', () => {
    let listener: ((snap: StabilizedTranscriptSnapshot) => void) | null = null
    const onStabilized = jest.fn((cb: (snap: StabilizedTranscriptSnapshot) => void) => {
      listener = cb
      return () => {
        listener = null
      }
    })
    Object.assign(window, {
      api: { ...originalApi, transcription: { onStabilized } }
    })

    let now = 1000
    jest.spyOn(Date, 'now').mockImplementation(() => now)

    useSettingsStore.setState({
      scriptureFollowAlongMode: 'auto-advance',
      audioCaptureEnabled: true
    })
    const { unmount } = renderHook(() => useScriptureFollowAlong())
    expect(onStabilized).toHaveBeenCalledTimes(1)
    expect(listener).not.toBeNull()

    // Live song suppresses follow-along
    useServiceFlowStore.setState({
      items: [{ id: 'song-item', title: 'Song', type: 'song' }],
      liveId: 'song-item'
    })
    now = 3000
    act(() => {
      listener?.({
        ...emptyStabilizedSnapshot(),
        display: {
          committedText: 'if the Lord be God follow him Then said Elijah',
          provisionalTail: ''
        }
      })
    })
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)

    // Clear live song -> follow-along advances cleanly to v2
    useServiceFlowStore.setState({ items: [], liveId: '' })
    now = 5000
    act(() => {
      listener?.({
        ...emptyStabilizedSnapshot(),
        display: {
          committedText: 'if the Lord be God follow him Then said Elijah unto the people',
          provisionalTail: ''
        }
      })
    })
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
    unmount()
  })
})
