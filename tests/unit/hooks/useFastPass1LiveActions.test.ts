/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import { useFastPass1LiveActions } from '../../../src/renderer/src/hooks/useFastPass1LiveActions'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useScriptureHistoryStore } from '../../../src/renderer/src/stores/scriptureHistoryStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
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
    await sendNext('u-allowed')
    expect(usePresentationStore.getState().liveSlideId).toBe(v2.id)
    unmount()
  })
})
