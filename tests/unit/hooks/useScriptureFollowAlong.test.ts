/** @jest-environment jsdom */
import { TranscriptStabilizer } from '../../../src/main/transcription/transcriptStabilizer'
import { ephesians, readingThrough } from '../../fixtures/ephesians'
import * as navigation from '../../../src/renderer/src/live/scriptureNavigation'
import * as aligned from '../../../src/renderer/src/hooks/useAlignedScriptureSlides'
import { getScriptureAutomationSuppression } from '../../../src/shared/liveSuggestions/scriptureAutomationExecutor'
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
          committedText:
            'if the Lord be God follow him Then said Elijah if the Lord be God follow him Then said Elijah unto the people',
          provisionalTail: ''
        }
      })
    })
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
    unmount()
  })

  const deck = ephesians.map((text, i) =>
    makeScripture('scripture-KJV-49-6-' + (10 + i), 'Ephesians 6:' + (10 + i), text)
  )
  function replay(mode: 'pre-stage' | 'auto-advance', slides: ProjectSlide[]) {
    let listener: (snap: StabilizedTranscriptSnapshot) => void
    let time = 10000
    jest.spyOn(Date, 'now').mockImplementation(() => time)
    Object.assign(window, {
      api: {
        transcription: {
          onStabilized: (cb: typeof listener) => {
            listener = cb
            return () => {}
          }
        }
      }
    })
    useSettingsStore.setState({ scriptureFollowAlongMode: mode, audioCaptureEnabled: true })
    usePresentationStore.setState({
      liveSlides: slides,
      liveSlideId: slides[0]!.id,
      activeSlideId: 'queued'
    })
    renderHook(() => useScriptureFollowAlong())
    return async (
      committedText: string,
      provisionalTail = '',
      delta = 3000,
      snapshot?: StabilizedTranscriptSnapshot
    ) => {
      time += delta
      await act(async () =>
        listener(
          snapshot ?? { ...emptyStabilizedSnapshot(), display: { committedText, provisionalTail } }
        )
      )
    }
  }

  it.each(['pre-stage', 'auto-advance'] as const)(
    'reads 10–14 with one missing word in %s',
    async (mode) => {
      const speak = replay(mode, deck)
      const prefix = 'stand therefore ' + 'word '.repeat(43)
      await speak(prefix)
      for (let i = 0; i < 4; i++) {
        const words = prefix + readingThrough(i)
        await speak(words.split(' ').slice(0, -2).join(' '), words.split(' ').slice(-2).join(' '))
        const state = usePresentationStore.getState()
        if (mode === 'pre-stage') {
          expect(state.liveSlideId).toBe(deck[i]!.id)
          expect(state.activeSlideId).toBe(deck[i + 1]!.id)
          expect(useScriptureHistoryStore.getState().preStagedNextRef).toBe(
            'Ephesians 6:' + (11 + i)
          )
          act(() => usePresentationStore.setState({ liveSlideId: state.activeSlideId }))
        } else {
          expect(state.activeSlideId).toBe('queued')
        }
        await speak(words)
        expect(usePresentationStore.getState().liveSlideId).toBe(deck[i + 1]!.id)
      }
    }
  )

  const fetched = {
    referenceLabel: 'Ephesians 6:14',
    verse: {
      id: 'KJV-49-6-14',
      translationId: 'KJV',
      bookNumber: 49,
      bookName: 'Ephesians',
      bookAbbreviation: 'Eph',
      chapter: 6,
      verse: 14,
      text: ephesians[4]!
    }
  }
  it.each(['ready', 'blackout', 'pause', 'capture', 'preview', 'navigation', 'expired'])(
    'revalidates delayed verse load after %s',
    async (reason) => {
      let finish!: (value: typeof fetched) => void
      jest
        .spyOn(navigation, 'fetchNextVerseForSlide')
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve
            })
        )
        .mockResolvedValue(null)
      const speak = replay('pre-stage', [deck[3]!])
      await speak(readingThrough(3))
      const suppression = getScriptureAutomationSuppression()
      await act(async () => {
        if (reason === 'blackout') {
          useOutputStore.setState({ outputMode: 'blackout' })
          useOutputStore.setState({ outputMode: 'live' })
        }
        if (reason === 'pause') {
          suppression.press(Date.now())
          suppression.release(Date.now(), 0, true)
        }
        if (reason === 'capture') {
          useSettingsStore.setState({ audioCaptureEnabled: false })
          useSettingsStore.setState({ audioCaptureEnabled: true })
        }
        if (reason === 'preview') usePresentationStore.setState({ activeSlideId: 'manual' })
        if (reason === 'navigation') usePresentationStore.setState({ liveSlideId: 'other' })
        if (reason === 'expired') jest.spyOn(Date, 'now').mockReturnValue(20000)
        finish(fetched)
      })
      expect(usePresentationStore.getState().activeSlideId).toBe(
        reason === 'ready' ? deck[4]!.id : reason === 'preview' ? 'manual' : 'queued'
      )
    }
  )
  it.each(['empty', 'reject'])('rearms after %s build only on fresh speech', async (failure) => {
    jest.spyOn(navigation, 'fetchNextVerseForSlide').mockResolvedValue(fetched)
    const build = jest.spyOn(aligned, 'buildScriptureSlidesFromCurrentSettings')
    if (failure === 'reject') build.mockRejectedValueOnce(Error('failed'))
    else build.mockResolvedValueOnce([])
    const speak = replay('auto-advance', [deck[3]!])
    await speak(readingThrough(3))
    await speak(readingThrough(3) + '.', '', 100)
    expect(build).toHaveBeenCalledTimes(1)
    expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
    await speak(readingThrough(3) + ' loins', '', 900)
    expect(usePresentationStore.getState().liveSlideId).toBe(deck[4]!.id)
  })

  it.each(['pre-stage', 'auto-advance'] as const)(
    'ignores shifted blackout speech then resumes in %s',
    async (mode) => {
      const speak = replay(mode, deck.slice(3))
      const prefix =
        Array.from({ length: 150 }, (_, i) => 'word' + i).join(' ') + ' ' + readingThrough(3)
      act(() => useOutputStore.setState({ outputMode: 'blackout' }))
      await speak(prefix, 'church')
      act(() => useOutputStore.setState({ outputMode: 'live' }))
      await speak(prefix, 'friends now')
      await speak(prefix.replace('having your', 'having our'), 'listen church')
      expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
      expect(usePresentationStore.getState().activeSlideId).toBe('queued')
      await speak(prefix + ' friends now ' + readingThrough(3))
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
    }
  )
  it.each([
    ['pre-stage', false],
    ['auto-advance', false],
    ['pre-stage', true],
    ['auto-advance', true]
  ] as const)('checks %s evidence during build, retained %s', async (mode, retained) => {
    jest.spyOn(navigation, 'fetchNextVerseForSlide').mockResolvedValue(fetched)
    let finish!: (slides: ProjectSlide[]) => void
    const build = jest
      .spyOn(aligned, 'buildScriptureSlidesFromCurrentSettings')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      )
    const speak = replay(mode, [deck[3]!])
    const suffix = ' congregation'.repeat(12)
    await speak('', readingThrough(3) + suffix)
    expect(build).toHaveBeenCalledTimes(1)
    await speak(
      '',
      (retained
        ? readingThrough(3).replace('and done', 'and having done')
        : 'unrelated commentary') +
        suffix +
        ' today',
      100
    )
    await act(async () => finish([deck[4]!]))
    if (retained) {
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
      return
    }
    expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
    expect(usePresentationStore.getState().activeSlideId).toBe('queued')
  })

  it.each(['pre-stage', 'auto-advance'] as const)(
    'rejects a revised blackout utterance from LocalAgreement2 in %s',
    async (mode) => {
      const speak = replay(mode, deck.slice(3))
      const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
      async function send(
        text: string,
        revision: number,
        kind: 'partial' | 'final'
      ): Promise<StabilizedTranscriptSnapshot['display']> {
        const { display } = stabilizer.ingest({
          text,
          kind,
          utteranceId: 'reading',
          revision,
          backendId: 'test',
          profileId: 'moonshine-base-unified-2000-v1',
          hypothesisContract: 'cumulative-utterance',
          audioTimeMs: 0,
          wallTimeMs: 0,
          windowStartMs: 0,
          windowEndMs: 1000,
          hopMs: 1000
        })!
        await speak(display.committedText, display.provisionalTail, 1100)
        return display
      }
      const phrase = 'and having done all to stand stand therefore having your'
      act(() => useOutputStore.setState({ outputMode: 'blackout' }))
      await send(phrase, 1, 'partial')
      act(() => useOutputStore.setState({ outputMode: 'live' }))
      const revised = await send('day ' + phrase, 2, 'partial')
      expect(revised.committedText).toBe('')
      const final = await send('day ' + phrase, 3, 'final')
      expect(final.committedText.toLowerCase()).toBe('day ' + phrase)
      expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
      expect(usePresentationStore.getState().activeSlideId).toBe('queued')
      await speak(final.committedText + ' ' + readingThrough(3))
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
    }
  )
  for (const mode of ['pre-stage', 'auto-advance'] as const) {
    it.each(['dwell', 'expired', 'failure'])(
      'does not revive ' + mode + ' on commentary after %s',
      async (reason) => {
        let finish!: (value: typeof fetched) => void
        const fetch = jest.spyOn(navigation, 'fetchNextVerseForSlide').mockResolvedValue(fetched)
        if (reason === 'expired')
          fetch.mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                finish = resolve
              })
          )
        if (reason === 'failure')
          jest
            .spyOn(aligned, 'buildScriptureSlidesFromCurrentSettings')
            .mockRejectedValueOnce(Error('failed'))
        const speak = replay(mode, reason === 'dwell' ? deck.slice(3) : [deck[3]!])
        const phrase = 'and having done all to stand stand therefore'
        await speak(phrase, '', reason === 'dwell' ? 500 : 3000)
        if (reason === 'expired') {
          await speak(phrase + ' listen', '', 4000)
          await act(async () => finish(fetched))
        }
        await speak(phrase + ' listen church', '', 60000)
        expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
        expect(usePresentationStore.getState().activeSlideId).toBe('queued')
        await speak(phrase + ' listen church ' + readingThrough(3))
        const state = usePresentationStore.getState()
        expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
      }
    )
  }

  for (const mode of ['pre-stage', 'auto-advance'] as const) {
    it.each(['dwell', 'delayed', 'failure', 'blackout', 'prepend'])(
      'rejects displaced ' + mode + ' evidence during %s',
      async (reason) => {
        let finish!: (value: typeof fetched) => void
        const fetch = jest.spyOn(navigation, 'fetchNextVerseForSlide').mockResolvedValue(fetched)
        if (reason === 'delayed')
          fetch.mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                finish = resolve
              })
          )
        if (reason === 'failure')
          jest
            .spyOn(aligned, 'buildScriptureSlidesFromCurrentSettings')
            .mockRejectedValueOnce(Error('failed'))
        const speak = replay(
          mode,
          reason === 'dwell' || reason === 'blackout' || reason === 'prepend'
            ? deck.slice(3)
            : [deck[3]!]
        )
        const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
        const common = {
          backendId: 'test',
          profileId: 'moonshine-base-unified-2000-v1',
          hypothesisContract: 'cumulative-utterance',
          audioTimeMs: 0,
          wallTimeMs: 0,
          windowStartMs: 5000,
          windowEndMs: 6000,
          hopMs: 1000,
          utteranceId: 'b'
        } as const
        if (reason === 'blackout') act(() => useOutputStore.setState({ outputMode: 'blackout' }))
        const first = stabilizer.ingest({
          ...common,
          text: 'and having done all to stand stand therefore friends',
          revision: 1,
          kind: 'partial'
        })!.display
        await speak(
          first.committedText,
          first.provisionalTail,
          reason === 'dwell' || reason === 'prepend' ? 500 : 3000
        )
        if (reason === 'blackout') act(() => useOutputStore.setState({ outputMode: 'live' }))
        const revised = stabilizer.ingest({
          ...common,
          kind: 'final',
          revision: 2,
          ...(reason === 'blackout' || reason === 'prepend'
            ? {
                utteranceId: 'a',
                windowStartMs: 0,
                text:
                  reason === 'prepend'
                    ? 'stand therefore'
                    : 'that ye may be able to withstand in the evil day'
              }
            : { text: 'day and done all to stand stand therefore listen church' })
        })!.display
        await speak(
          revised.committedText,
          revised.provisionalTail,
          reason === 'dwell' ? 1100 : 3500
        )
        if (reason === 'delayed') await act(async () => finish(fetched))
        expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
        expect(usePresentationStore.getState().activeSlideId).toBe('queued')
        await speak(revised.committedText + ' ' + revised.provisionalTail + ' ' + readingThrough(3))
        const state = usePresentationStore.getState()
        expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
      }
    )
  }

  for (const mode of ['pre-stage', 'auto-advance'] as const) {
    it.each(['startup', 'restored', 'shortened', 'pending'])(
      'handles ' + mode + ' with %s transcript',
      async (reason) => {
        let finish!: (value: typeof fetched) => void
        if (reason === 'pending')
          jest
            .spyOn(navigation, 'fetchNextVerseForSlide')
            .mockImplementationOnce(
              () =>
                new Promise((resolve) => {
                  finish = resolve
                })
            )
            .mockResolvedValue(null)
        const speak = replay(mode, reason === 'pending' ? [deck[3]!] : deck.slice(3))
        const phrase = 'and having done all to stand stand therefore'
        if (reason === 'pending') {
          await speak(readingThrough(3), '', 1100)
          await speak(readingThrough(3) + ' friends', '', 100)
          await act(async () => finish(fetched))
        } else if (reason === 'startup') {
          await speak('', '', 1500)
          await speak(phrase, '', 100)
        } else {
          if (reason === 'shortened') act(() => useOutputStore.setState({ outputMode: 'blackout' }))
          await speak('', phrase, 500)
          if (reason === 'shortened') act(() => useOutputStore.setState({ outputMode: 'live' }))
          await speak('', 'and having done all to stand', 200)
          const final = reason === 'shortened' ? 'amen' : phrase
          await speak(final, '', 1100)
          expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
          expect(usePresentationStore.getState().activeSlideId).toBe('queued')
          await speak(final + ' ' + ephesians[3] + ' ' + ephesians[4])
        }
        const state = usePresentationStore.getState()
        expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
      }
    )
  }

  for (const mode of ['pre-stage', 'auto-advance'] as const) {
    it.each([
      'withdrawal',
      'correction',
      'leading correction',
      'fetch repeat',
      'build repeat',
      'tail correction',
      'short correction',
      'longer final',
      'blackout',
      'duplicates',
      'overflow',
      'withdraw required'
    ])('tracks actual ' + mode + ' LocalAgreement2 %s across an empty tail', async (reason) => {
      let finish!: (value: typeof fetched) => void
      const delaying =
        reason === 'fetch repeat' || reason.includes('correction') || reason === 'withdraw required'
      if (delaying)
        jest
          .spyOn(navigation, 'fetchNextVerseForSlide')
          .mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                finish = resolve
              })
          )
          .mockResolvedValue(null)
      let built!: (slides: ProjectSlide[]) => void
      if (reason === 'build repeat') {
        jest.spyOn(navigation, 'fetchNextVerseForSlide').mockResolvedValue(fetched)
        jest.spyOn(aligned, 'buildScriptureSlidesFromCurrentSettings').mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              built = resolve
            })
        )
      }
      const speak = replay(mode, delaying || reason === 'build repeat' ? [deck[3]!] : deck.slice(3))
      const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
      const phrase = 'and having done all to stand stand therefore'
      const send = async (
        text: string,
        revision: number,
        kind: 'partial' | 'final',
        delta: number
      ): Promise<void> => {
        const update = stabilizer.ingest({
          text,
          kind,
          utteranceId: 'b',
          revision,
          backendId: 'test',
          profileId: 'moonshine-base-unified-2000-v1',
          hypothesisContract: 'cumulative-utterance',
          audioTimeMs: 0,
          wallTimeMs: 0,
          windowStartMs: 0,
          windowEndMs: 1000,
          hopMs: 1000
        })!
        expect(update.hasPendingSpeech).toBe(kind === 'partial')
        await speak('', '', delta, update)
      }
      if (reason.endsWith('repeat')) {
        await send(phrase, 1, 'partial', 500)
        await send(phrase + ' ' + phrase, 2, 'partial', 700)
        await send(phrase + ' listen church', 3, 'final', 100)
        await act(async () => (reason === 'fetch repeat' ? finish(fetched) : built([deck[4]!])))
        expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
        expect(usePresentationStore.getState().activeSlideId).toBe('queued')
        await speak(phrase + ' listen church ' + readingThrough(3))
      } else if (reason === 'longer final') {
        act(() => useOutputStore.setState({ outputMode: 'blackout' }))
        await send(phrase, 1, 'partial', 500)
        act(() => useOutputStore.setState({ outputMode: 'live' }))
        const corrected = 'and having done all to stand now listen everyone'
        await send(corrected, 2, 'final', 100)
        await speak(corrected + ' and having done all to stand ' + ephesians[4])
      } else if (reason === 'tail correction' || reason === 'short correction') {
        await send(
          reason === 'tail correction' ? readingThrough(3) : phrase + ' having your',
          1,
          'partial',
          1100
        )
        await send(
          reason === 'tail correction'
            ? readingThrough(3).replace('and done', 'and having done')
            : phrase + ' having',
          2,
          'final',
          100
        )
        await act(async () => finish(fetched))
      } else if (reason === 'leading correction' || reason === 'withdraw required') {
        await send('friend ' + phrase, 1, 'partial', 1100)
        await send(
          reason === 'leading correction' ? 'friends ' + phrase : 'friends listen stand therefore',
          2,
          'final',
          100
        )
        await act(async () => finish(fetched))
        if (reason === 'withdraw required') {
          expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
          expect(usePresentationStore.getState().activeSlideId).toBe('queued')
          await speak('friends listen stand therefore ' + readingThrough(3))
        }
      } else if (reason === 'correction') {
        await send(phrase + ' friends', 1, 'partial', 1100)
        await send(phrase + ' church', 2, 'final', 100)
        await act(async () => finish(fetched))
      } else {
        if (reason === 'blackout') act(() => useOutputStore.setState({ outputMode: 'blackout' }))
        await send(phrase, 1, 'partial', 500)
        await send('and having done all to stand', 2, 'partial', 200)
        expect(stabilizer.getSnapshot().display.provisionalTail).toBe('')
        if (reason === 'overflow')
          for (let rev = 3; rev <= 40; rev++)
            await send('and having done all to stand comment ' + rev, rev, 'partial', 150)
        if (reason === 'duplicates')
          for (let rev = 3; rev <= 40; rev++)
            await send('and having done all to stand', rev, 'partial', 150)
        if (reason === 'blackout') act(() => useOutputStore.setState({ outputMode: 'live' }))
        await send(phrase, 41, 'final', 1100)
        expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
        expect(usePresentationStore.getState().activeSlideId).toBe('queued')
        await speak(phrase + ' ' + readingThrough(3))
      }
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
    })
  }

  for (const mode of ['pre-stage', 'auto-advance'] as const) {
    it.each([
      [
        'and done all to stand',
        'let us pause there and think about this the word stand therefore means to hold your ground'
      ],
      ['and done all to stand', 'the word stand therefore means to hold your ground'],
      ['and having done all to stand', 'what does stand therefore mean'],
      [ephesians[3]!, 'therefore having your faith tested']
    ])('rejects commentary before the opening in ' + mode + ' %s %s', async (first, comment) => {
      const speak = replay(mode, deck.slice(3))
      const sermon = first + ' ' + comment
      await speak(first)
      await speak(sermon, '', 12000)
      expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
      expect(usePresentationStore.getState().activeSlideId).toBe('queued')
      await speak(sermon + ' ' + first + ' stand therefore')
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
    })
    it('follows corrected partial speech across a shifted sermon window in ' + mode, async () => {
      const speak = replay(mode, deck.slice(2))
      const stabilizer = new TranscriptStabilizer({ policyId: 'local-agreement-2' })
      const common = {
        backendId: 'test',
        profileId: 'moonshine-base-unified-2000-v1',
        hypothesisContract: 'cumulative-utterance',
        audioTimeMs: 0,
        wallTimeMs: 0,
        windowStartMs: 0,
        windowEndMs: 1000,
        hopMs: 1000
      } as const
      const prefix = 'stand therefore ' + 'word '.repeat(43) + ephesians.slice(0, 3).join(' ')
      await speak(
        '',
        '',
        3000,
        stabilizer.ingest({
          ...common,
          kind: 'final',
          text: prefix,
          utteranceId: 'a',
          revision: 1
        })!
      )
      const verse = ephesians[3]!.replace('and having done', 'and done')
      const updates = [
        'Wherefore take onto you',
        verse.split(' ').slice(0, 8).join(' '),
        verse.split(' ').slice(0, 16).join(' '),
        verse + ' Stand therefore having your',
        verse + ' ' + ephesians[4]
      ]
      for (const [i, text] of updates.entries()) {
        await speak(
          '',
          '',
          3000,
          stabilizer.ingest({
            ...common,
            kind: i === 4 ? 'final' : 'partial',
            text,
            utteranceId: 'b',
            revision: i + 1
          })!
        )
        if (i === 0 && mode === 'pre-stage')
          act(() =>
            usePresentationStore.setState({
              liveSlideId: usePresentationStore.getState().activeSlideId
            })
          )
        if (i < 3) expect(usePresentationStore.getState().liveSlideId).toBe(deck[3]!.id)
      }
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
    })
  }

  for (const mode of ['pre-stage', 'auto-advance'] as const) {
    it('resumes ' + mode + ' on the first reading after a silent hold', async () => {
      const speak = replay(mode, deck.slice(3))
      const suppression = getScriptureAutomationSuppression()
      suppression.press(Date.now())
      suppression.release(Date.now() + 1000, 60)
      await speak(readingThrough(3), '', 11000)
      const state = usePresentationStore.getState()
      expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
    })
    it.each(['streaming-direct', 'local-agreement-2'] as const)(
      'follows word-by-word ' + mode + ' speech after a long sermon with %s',
      async (policyId) => {
        const speak = replay(mode, deck.slice(3))
        const stabilizer = new TranscriptStabilizer({ policyId })
        const common = {
          backendId: 'test',
          profileId: 'moonshine-base-unified-2000-v1',
          hypothesisContract: 'cumulative-utterance',
          audioTimeMs: 0,
          wallTimeMs: 0,
          windowStartMs: 0,
          windowEndMs: 1000,
          hopMs: 1000
        } as const
        const prefix = Array.from({ length: 150 }, (_, i) => 'word' + i).join(' ')
        await speak(
          '',
          '',
          3000,
          stabilizer.ingest({
            ...common,
            kind: 'final',
            text: prefix,
            utteranceId: 'a',
            revision: 1
          })!
        )
        const words = (
          'let us read verse thirteen together now please ' +
          ephesians.slice(3).join(' ').replace('and having done', 'and done')
        ).split(' ')
        for (let i = 1; i <= words.length; i++) {
          const update = stabilizer.ingest({
            ...common,
            kind: i === words.length ? 'final' : 'partial',
            text: words.slice(0, i).join(' '),
            utteranceId: 'b',
            revision: i
          })
          if (update) await speak('', '', 500, update)
        }
        const state = usePresentationStore.getState()
        expect(mode === 'pre-stage' ? state.activeSlideId : state.liveSlideId).toBe(deck[4]!.id)
      }
    )
  }
})
