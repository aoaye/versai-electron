/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import {
  executeVoiceNavigationIntentWithFeedback,
  useFastPass1LiveActions
} from '../../../src/renderer/src/hooks/useFastPass1LiveActions'
import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useScriptureHistoryStore } from '../../../src/renderer/src/stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useStageRuntimeStore } from '../../../src/renderer/src/stores/stageRuntimeStore'
import { buildStagePayloadForRoute } from '../../../src/renderer/src/utils/outputPayloads'
import {
  getScriptureAutomationSuppression,
  resetScriptureAutomationSuppressionForTests
} from '../../../src/shared/liveSuggestions/scriptureAutomationExecutor'
import type { TranscriptionHypothesis } from '../../../src/shared/transcription'
import type { ProjectSlide } from '../../../src/shared/types'

function makeScripture(id: string, ref: string, text = 'Sample text'): ProjectSlide {
  return {
    id,
    text,
    contentKind: 'scripture',
    scripture: { arrangement: 'stacked', primary: { reference: ref, text, label: 'KJV' } }
  }
}

describe('useFastPass1LiveActions', () => {
  const v1 = makeScripture('scripture-KJV-11-18-21', '1 Kings 18:21')
  const v2 = makeScripture('scripture-KJV-11-18-22', '1 Kings 18:22')
  let originalApi: typeof window.api

  beforeEach(() => {
    originalApi = window.api
    resetScriptureAutomationSuppressionForTests()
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
    useSettingsStore.setState({
      voiceNavigationCuesEnabled: true,
      audioCaptureEnabled: true,
      presentationMode: 'direct-live'
    })
  })

  afterEach(() => {
    Object.assign(window, { api: originalApi })
    jest.restoreAllMocks()
  })

  it('dispatches on Pass-1 endpoint in < 500ms without waiting for Pass-2 and never double-fires on Pass-2 arrival', async () => {
    let listener: ((h: TranscriptionHypothesis) => void) | null = null
    const onHypothesis = jest.fn((cb: (h: TranscriptionHypothesis) => void) => {
      listener = cb
      return () => {
        listener = null
      }
    })
    Object.assign(window, {
      api: { ...originalApi, transcription: { onHypothesis } }
    })
    const toast = jest.fn()
    const { unmount } = renderHook(() => useFastPass1LiveActions(toast))

    const startedAt = performance.now()
    await act(async () => {
      listener?.({
        text: 'next verse',
        kind: 'partial',
        pass: 'pass1',
        isPass1Endpoint: true,
        utteranceId: 'utt-fast-1',
        revision: 1,
        audioTimeMs: 1000,
        wallTimeMs: Date.now(),
        backendId: 'zipformer-en',
        profileId: 'zipformer-en',
        hypothesisContract: 'streaming-incremental',
        windowStartMs: 0,
        windowEndMs: 1000,
        hopMs: 100
      })
    })
    const elapsedMs = performance.now() - startedAt
    expect(elapsedMs).toBeLessThan(500)
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
    expect(toast).toHaveBeenCalledWith('Voice cue: Next verse', 'info', 2000)

    // Simulated Pass-2 final arriving 1,500ms later must NOT double-fire
    await act(async () => {
      listener?.({
        text: 'Next verse.',
        kind: 'final',
        pass: 'pass2',
        utteranceId: 'utt-fast-1',
        revision: 2,
        audioTimeMs: 1000,
        wallTimeMs: Date.now() + 1500,
        backendId: 'zipformer-en',
        profileId: 'zipformer-en',
        hypothesisContract: 'streaming-incremental',
        windowStartMs: 0,
        windowEndMs: 1000,
        hopMs: 100
      })
    })
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
    expect(toast).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('remembers both completed and blocked endpoints across opt-out and re-enable', async () => {
    let listener: ((h: TranscriptionHypothesis) => void) | undefined
    const onHypothesis = (cb: (h: TranscriptionHypothesis) => void): (() => void) => {
      listener = cb
      return () => {
        listener = undefined
      }
    }
    Object.assign(window, { api: { ...originalApi, transcription: { onHypothesis } } })
    const third = makeScripture('scripture-KJV-11-18-23', '1 Kings 18:23')
    usePresentationStore.setState({ liveSlides: [v1, v2, third] })
    const { unmount } = renderHook(() => useFastPass1LiveActions())
    const send = async (utteranceId: string, pass: 'pass1' | 'pass2'): Promise<void> => {
      await act(async () =>
        listener?.({
          text: 'next verse',
          kind: pass === 'pass1' ? 'partial' : 'final',
          pass,
          isPass1Endpoint: pass === 'pass1',
          utteranceId
        } as TranscriptionHypothesis)
      )
    }
    const now = jest.spyOn(Date, 'now').mockReturnValue(10000)
    try {
      await send('completed', 'pass1')
      expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
      await act(async () => useSettingsStore.setState({ voiceNavigationCuesEnabled: false }))
      now.mockReturnValue(12000)
      await send('blocked', 'pass1')
      await act(async () => useSettingsStore.setState({ voiceNavigationCuesEnabled: true }))
      now.mockReturnValue(14000)
      await send('completed', 'pass2')
      await send('blocked', 'pass2')
      expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
      await send('fresh', 'pass1')
      expect(usePresentationStore.getState().liveSlideId).toBe(third.id)
    } finally {
      now.mockRestore()
      unmount()
    }
  })

  it('blocks voice cues when frozen, blacked out, or VRS-394 hold/snooze is active', async () => {
    let listener: ((h: TranscriptionHypothesis) => void) | null = null
    Object.assign(window, {
      api: {
        ...originalApi,
        transcription: {
          onHypothesis: (cb: (h: TranscriptionHypothesis) => void) => {
            listener = cb
            return () => {
              listener = null
            }
          }
        }
      }
    })
    const { unmount } = renderHook(() => useFastPass1LiveActions())

    const sendNext = async (uttId: string): Promise<void> => {
      await act(async () => {
        listener?.({
          text: 'next verse',
          kind: 'final',
          utteranceId: uttId,
          revision: 1,
          audioTimeMs: 1000,
          wallTimeMs: Date.now(),
          backendId: 'nemotron-en',
          profileId: 'nemotron-en',
          hypothesisContract: 'streaming-incremental',
          windowStartMs: 0,
          windowEndMs: 1000,
          hopMs: 100
        })
      })
    }

    useOutputStore.setState({ isFrozen: true })
    await sendNext('u-frozen')
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)

    useOutputStore.setState({ isFrozen: false, outputMode: 'blackout' })
    await sendNext('u-blackout')
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)

    // VRS-394 timed snooze blocks voice cues
    useOutputStore.setState({ isFrozen: false, outputMode: 'live' })
    const now = Date.now()
    const suppression = getScriptureAutomationSuppression()
    suppression.press(now)
    suppression.release(now + 100, 15)
    await sendNext('u-snooze')
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)

    // Unblocked after clearing snooze (manual 5s suppression does NOT block voice cues)
    resetScriptureAutomationSuppressionForTests()
    getScriptureAutomationSuppression().suppress(now, 5000)
    for (const id of ['u-snooze', 'u-frozen', 'u-blackout']) {
      await sendNext(id)
      expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)
    }
    await sendNext('u-allowed')
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
    unmount()
  })

  it('leaves queued Preview and agenda identity intact for voice steps within the live deck', async () => {
    const third = makeScripture('scripture-KJV-11-18-23', '1 Kings 18:23')
    const slides = [v1, v2, third]
    usePresentationStore.setState({
      liveSlides: slides,
      transientPreviewSlides: slides,
      activeSlideId: third.id,
      previewLockedToLive: false
    })
    useServiceFlowStore.setState({ liveId: 'reading' })
    const execute = executeVoiceNavigationIntentWithFeedback
    await execute({ type: 'next_verse' })
    expect(usePresentationStore.getState()).toMatchObject({
      activeSlideId: third.id,
      liveSlideId: v2.id,
      previewLockedToLive: false
    })
    await execute({ type: 'prev_verse' })
    expect(usePresentationStore.getState()).toMatchObject({
      activeSlideId: third.id,
      liveSlideId: v1.id,
      previewLockedToLive: false
    })
    await execute({ type: 'jump_to_verse', verse: 22 })
    expect(usePresentationStore.getState()).toMatchObject({
      activeSlideId: third.id,
      liveSlideId: v2.id,
      previewLockedToLive: false
    })
    expect(useServiceFlowStore.getState().liveId).toBe('reading')
  })

  it('cancels a slow chapter change even after a hold is released', async () => {
    const getVersesByRange = jest.fn(
      async (translationId: string, bookNumber: number, chapter: number, verse: number) => {
        const suppression = getScriptureAutomationSuppression()
        suppression.press(100)
        suppression.release(700, 15)
        return {
          success: true,
          data: [
            { translationId, bookNumber, chapter, verse, bookName: '1 Kings', text: 'not live' }
          ]
        }
      }
    )
    Object.assign(window, { api: { ...originalApi, bible: { getVersesByRange } } })
    expect(
      (await executeVoiceNavigationIntentWithFeedback({ type: 'next_chapter' })).executed
    ).toBe(false)
    expect(getVersesByRange).toHaveBeenCalledTimes(1)
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)
  })

  it('navigates chapters inside Ephesians and recalls passage history without taking Preview', async () => {
    useSettingsStore.setState({
      presentationMode: 'preview-live',
      secondaryTranslationId: null,
      primaryTranslationId: 'kjv'
    })
    const initial = makeScripture('scripture-KJV-49-6-13', 'Ephesians 6:13')
    usePresentationStore.setState({
      liveSlides: [initial],
      liveSlideId: initial.id,
      transientPreviewSlides: [v1],
      activeSlideId: v1.id
    })
    useBibleStore.setState({
      installedBibles: [{ id: 'kjv', name: 'King James Version', language: 'en' }] as never
    })
    const getVersesByRange = jest.fn(
      async (translationId: string, bookNumber: number, chapter: number, verse: number) => ({
        success: true,
        data:
          chapter <= 6
            ? [
                {
                  translationId,
                  bookNumber,
                  bookName: 'Ephesians',
                  chapter,
                  verse,
                  text: 'Sample chapter ' + chapter
                }
              ]
            : []
      })
    )
    Object.assign(window, { api: { ...originalApi, bible: { getVersesByRange } } })
    const live = (): string | undefined =>
      usePresentationStore.getState().liveSlides[0]?.scripture?.primary.reference
    const execute = executeVoiceNavigationIntentWithFeedback
    expect((await execute({ type: 'next_chapter' })).executed).toBe(false)
    expect(live()).toBe('Ephesians 6:13')
    expect((await execute({ type: 'prev_chapter' })).executed).toBe(true)
    expect(getVersesByRange).toHaveBeenLastCalledWith('kjv', 49, 5, 1, 1)
    expect(live()).toBe('Ephesians 5:1')
    expect((await execute({ type: 'next_chapter' })).executed).toBe(true)
    expect(live()).toBe('Ephesians 6:1')
    expect((await execute({ type: 'jump_to_chapter', chapter: 2 })).executed).toBe(true)
    expect(live()).toBe('Ephesians 2:1')
    expect((await execute({ type: 'prev_scripture' })).executed).toBe(true)
    expect(live()).toBe('Ephesians 6:1')
    expect(usePresentationStore.getState().activeSlideId).toBe(v1.id)
    expect(usePresentationStore.getState().transientPreviewSlides).toEqual([v1])
  })

  it('rejects late chapter responses when the operator withdraws permission', async () => {
    const getVersesByRange = jest.fn(
      async (translationId: string, bookNumber: number, chapter: number, verse: number) => {
        useSettingsStore.setState({ voiceNavigationCuesEnabled: false })
        useSettingsStore.setState({ voiceNavigationCuesEnabled: true })
        return {
          success: true,
          data: [
            { translationId, bookNumber, chapter, verse, bookName: '1 Kings', text: 'not live' }
          ]
        }
      }
    )
    Object.assign(window, { api: { ...originalApi, bible: { getVersesByRange } } })
    expect(
      (await executeVoiceNavigationIntentWithFeedback({ type: 'next_chapter' })).executed
    ).toBe(false)
    expect(getVersesByRange).toHaveBeenCalledTimes(1)
    expect(usePresentationStore.getState().liveSlideId).toBe(v1.id)
  })

  it('never narrows an entire chapter or expands a disjoint passage during a version change', async () => {
    useBibleStore.setState({
      installedBibles: [
        { id: 'KJV', name: 'King James Version' },
        { id: 'ASV', name: 'American Standard Version' }
      ] as never
    })
    const getVersesByRange = jest.fn(async () => ({ success: true, data: [] }))
    Object.assign(window, { api: { ...originalApi, bible: { getVersesByRange } } })
    for (const [id, reference] of [
      ['5-32-1', 'Ephesians 5:32; 6:1'],
      ['6-1_3', 'Ephesians 6:1,3'],
      ['6-1-24', 'Ephesians 6']
    ]) {
      const slide = makeScripture('scripture-KJV-49-' + id + '-continuous', reference)
      usePresentationStore.setState({ liveSlides: [slide], liveSlideId: slide.id })
      const result = await executeVoiceNavigationIntentWithFeedback({
        type: 'switch_translation',
        targetTranslationQuery: 'ASV'
      })
      expect(result.executed).toBe(false)
      expect(result.toastType).toBe('warning')
      expect(usePresentationStore.getState().liveSlideId).toBe(slide.id)
    }
    expect(getVersesByRange).toHaveBeenCalledTimes(1)
    expect(getVersesByRange).toHaveBeenCalledWith('ASV', 49, 6, 1, 24)
  })

  it('switches live translation, bounces back via prev_translation, and handles missing translations without touching Stage Notes (VRS-361)', async () => {
    jest.useFakeTimers()
    try {
      const johnKjv = makeScripture(
        'scripture-KJV-43-3-16',
        'John 3:16',
        'For God so loved the world'
      )
      usePresentationStore.setState({
        liveSlides: [johnKjv],
        liveSlideId: johnKjv.id,
        activeSlideId: johnKjv.id,
        transientPreviewSlides: []
      })
      useBibleStore.setState({
        installedBibles: [
          { id: 'kjv', name: 'King James Version', language: 'en' },
          { id: 'niv', name: 'New International Version', language: 'en' },
          { id: 'nlt', name: 'New Living Translation', language: 'en' }
        ] as never
      })
      useSettingsStore.setState({
        primaryTranslationId: 'kjv',
        secondaryTranslationId: 'niv',
        presentationMode: 'direct-live',
        scriptureVerseLayout: 'continuous',
        scriptureDualArrangement: 'stacked'
      })
      useOutputStore.getState().clearStageNotice()
      useStageRuntimeStore.setState({
        message: {
          text: 'Pastor cue: wait 10s',
          sentAtMs: 0,
          expiresAtMs: null,
          targetProfileIds: null
        } as never
      })

      const getVersesByRange = jest.fn(async (translationId: string) => {
        if (translationId === 'niv') {
          return {
            success: true,
            data: [
              {
                translationId: 'niv',
                bookNumber: 43,
                bookName: 'John',
                chapter: 3,
                verse: 16,
                text: 'For God so loved the world that he gave his one and only Son'
              }
            ]
          }
        }
        if (translationId === 'kjv') {
          return {
            success: true,
            data: [
              {
                translationId: 'kjv',
                bookNumber: 43,
                bookName: 'John',
                chapter: 3,
                verse: 16,
                text: 'For God so loved the world, that he gave his only begotten Son'
              }
            ]
          }
        }
        return { success: true, data: [] }
      })

      Object.assign(window, {
        api: {
          ...originalApi,
          bible: {
            getBooks: jest.fn(async () => ({
              success: true,
              data: [{ bookNumber: 43, bookName: 'John', bookAbbreviation: 'JHN' }]
            })),
            getVersesByRange,
            getVersesByCanonicalIds: jest.fn(async () => ({ success: true, data: [] })),
            alignSecondaryForPrimaryVerses: jest.fn(async () => ({ success: false }))
          }
        }
      })

      // 1. Switch KJV -> NIV (also suppresses duplicate secondary NIV+NIV)
      const switched = await executeVoiceNavigationIntentWithFeedback({
        type: 'switch_translation',
        targetTranslationQuery: 'NIV'
      })
      expect(switched.executed).toBe(true)
      expect(switched.toastMessage).toBe('Voice cue: Switched to NIV')
      expect(useScriptureHistoryStore.getState().previousTranslationId).toBe('kjv')
      const liveAfterNiv = usePresentationStore.getState().liveSlides[0]!
      expect(liveAfterNiv.scripture?.primary?.label?.toUpperCase()).toBe('NIV')
      expect(liveAfterNiv.scripture?.secondary).toBeUndefined()

      // 2. Already on NIV -> no-op, previousTranslationId stays 'kjv'
      const noop = await executeVoiceNavigationIntentWithFeedback({
        type: 'switch_translation',
        targetTranslationQuery: 'NIV'
      })
      expect(noop.executed).toBe(false)
      expect(useScriptureHistoryStore.getState().previousTranslationId).toBe('kjv')

      // 3. Recognized-but-uninstalled Douay-Rheims -> leaves live slide intact, sets warning toast + stageNotice pill
      const missing = await executeVoiceNavigationIntentWithFeedback({
        type: 'switch_translation',
        targetTranslationQuery: 'Douay-Rheims'
      })
      expect(missing.executed).toBe(false)
      expect(missing.toastType).toBe('warning')
      expect(missing.toastMessage).toBe('Douay-Rheims not installed — showing NIV')
      expect(missing.stageNotice?.text).toBe(
        'Requested: Douay-Rheims (not installed) — showing NIV'
      )
      useOutputStore
        .getState()
        .showStageNotice(missing.stageNotice!.text, { tone: missing.stageNotice!.tone })
      expect(useOutputStore.getState().stageNotice?.text).toContain('Douay-Rheims')
      // Stage payload carries stageNotice independently of operator Stage Note
      const payload = buildStagePayloadForRoute(
        {
          isBlackout: false,
          isLogoOnly: false,
          isClear: false,
          liveOutputText: '',
          liveSlideId: liveAfterNiv.id,
          liveSlides: [liveAfterNiv],
          isTimerActive: false,
          countdownTimeLeft: 0,
          defaultTransition: 'fade',
          defaultTransitionDuration: 300,
          currentTime: new Date(),
          stageNotice: useOutputStore.getState().stageNotice
        },
        {
          id: 'r1',
          name: 'Main Stage',
          profileId: 'p1',
          enabled: true,
          bindingStatus: 'unbound'
        } as never,
        null
      )
      expect(payload.stageNotice?.text).toContain('Douay-Rheims')
      expect(useStageRuntimeStore.getState().message?.text).toBe('Pastor cue: wait 10s')

      // Auto-clears after 6000ms
      act(() => {
        jest.advanceTimersByTime(6000)
      })
      expect(useOutputStore.getState().stageNotice).toBeNull()

      // 4. Bounce back via prev_translation -> restores KJV
      const back = await executeVoiceNavigationIntentWithFeedback({ type: 'prev_translation' })
      expect(back.executed).toBe(true)
      expect(back.toastMessage).toBe('Voice cue: Back to KJV')
      expect(useScriptureHistoryStore.getState().previousTranslationId).toBe('niv')
      expect(
        usePresentationStore.getState().liveSlides[0]?.scripture?.primary?.label?.toUpperCase()
      ).toBe('KJV')

      // 5. Missing verse in target translation (versification gap) leaves live intact
      getVersesByRange.mockResolvedValueOnce({ success: true, data: [] })
      const missingVerse = await executeVoiceNavigationIntentWithFeedback({
        type: 'switch_translation',
        targetTranslationQuery: 'NLT'
      })
      expect(missingVerse.executed).toBe(false)
      expect(missingVerse.toastType).toBe('warning')
      expect(
        usePresentationStore.getState().liveSlides[0]?.scripture?.primary?.label?.toUpperCase()
      ).toBe('KJV')

      // VRS-427 explicit live commands leave the operator's preview intact.
      useSettingsStore.setState({ presentationMode: 'preview-live' })
      usePresentationStore.setState({ transientPreviewSlides: [v1], activeSlideId: v1.id })
      const switchedInPreview = await executeVoiceNavigationIntentWithFeedback({
        type: 'switch_translation',
        targetTranslationQuery: 'NIV'
      })
      expect(switchedInPreview.executed).toBe(true)
      expect(switchedInPreview.toastMessage).toBe('Voice cue: Switched to NIV')
      expect(
        usePresentationStore.getState().liveSlides[0]?.scripture?.primary.label?.toUpperCase()
      ).toBe('NIV')
      expect(usePresentationStore.getState().transientPreviewSlides).toEqual([v1])
      expect(usePresentationStore.getState().activeSlideId).toBe(v1.id)
      expect(useSettingsStore.getState().primaryTranslationId).toBe('kjv')
      const previous = await executeVoiceNavigationIntentWithFeedback({ type: 'prev_translation' })
      expect(previous.executed).toBe(true)
      expect(
        usePresentationStore.getState().liveSlides[0]?.scripture?.primary.label?.toUpperCase()
      ).toBe('KJV')
    } finally {
      jest.useRealTimers()
    }
  })

  it('wires onHypothesis to warning toast and stageNotice pill for uninstalled translations (VRS-361)', async () => {
    let listener: ((h: TranscriptionHypothesis) => void) | null = null
    Object.assign(window, {
      api: {
        ...originalApi,
        transcription: {
          onHypothesis: (cb: (h: TranscriptionHypothesis) => void) => {
            listener = cb
            return () => {
              listener = null
            }
          }
        }
      }
    })
    useBibleStore.setState({
      installedBibles: [{ id: 'kjv', name: 'King James Version', language: 'en' }] as never
    })
    useSettingsStore.setState({
      voiceNavigationCuesEnabled: true,
      audioCaptureEnabled: true,
      primaryTranslationId: 'kjv'
    })
    useOutputStore.getState().clearStageNotice()
    const toast = jest.fn()
    const { unmount } = renderHook(() => useFastPass1LiveActions(toast))

    await act(async () => {
      listener?.({
        text: "let's see that in Douay-Rheims",
        kind: 'final',
        utteranceId: 'utt-missing-tx',
        revision: 1,
        audioTimeMs: 1000,
        wallTimeMs: Date.now(),
        backendId: 'nemotron-en',
        profileId: 'nemotron-en',
        hypothesisContract: 'streaming-incremental',
        windowStartMs: 0,
        windowEndMs: 1000,
        hopMs: 100
      })
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(useOutputStore.getState().stageNotice?.text).toBe(
      'Requested: Douay-Rheims (not installed) — showing KJV'
    )
    expect(toast).toHaveBeenCalledWith('Douay-Rheims not installed — showing KJV', 'warning', 4000)
    useOutputStore.getState().clearStageNotice()
    unmount()
  })
})
