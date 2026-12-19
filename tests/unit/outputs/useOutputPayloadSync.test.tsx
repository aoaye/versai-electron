import { act, renderHook } from '@testing-library/react'
import { useOutputPayloadSync } from '../../../src/renderer/src/outputs/useOutputPayloadSync'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { BUILTIN_TEMPLATE_IDS } from '../../../src/shared/displayTemplates'

function stubApi(): {
  audience: { sendSyncPayload: jest.Mock }
  stage: { sendSyncPayload: jest.Mock; sendRouteSyncPayload: jest.Mock }
  stream: { sendSyncPayload: jest.Mock }
  emitWindowReady: () => void
} {
  const audience = { sendSyncPayload: jest.fn() }
  const stage = { sendSyncPayload: jest.fn(), sendRouteSyncPayload: jest.fn() }
  const stream = { sendSyncPayload: jest.fn() }
  let readyListener:
    | ((info: { role: 'audience' | 'stage' | 'stream'; routeId?: string }) => void)
    | null = null
  window.api = {
    audience,
    stage,
    stream,
    window: {
      onOutputWindowReady: jest.fn((cb) => {
        readyListener = cb
        return () => {
          readyListener = null
        }
      })
    }
  } as unknown as typeof window.api
  return {
    audience,
    stage,
    stream,
    emitWindowReady: () => readyListener?.({ role: 'audience' })
  }
}

describe('useOutputPayloadSync', () => {
  let rafQueue: FrameRequestCallback[] = []
  let rafSpy: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    rafQueue = []
    rafSpy = jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    stubApi()
  })

  afterEach(() => {
    rafSpy.mockRestore()
  })

  const flushRaf = (): void => {
    const pending = [...rafQueue]
    rafQueue = []
    pending.forEach((cb) => cb(0))
  }

  it('coalesces live store ticks to rAF, ignores preview-only ticks, and resyncs on window-ready', () => {
    const api = stubApi()
    const { unmount } = renderHook(() => useOutputPayloadSync())

    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(1)
    expect(api.stage.sendRouteSyncPayload).toHaveBeenCalledTimes(1)
    expect(api.stream.sendSyncPayload).toHaveBeenCalledTimes(1)

    // Preview-only mutations and currentTime ticks must not schedule output sync
    act(() => {
      useServiceFlowStore.getState().setActiveId('preview-only')
      useMediaStore.getState().setPlayback({ currentTime: 12.5 })
      useMediaStore.setState((s) => ({
        livePlayback: { ...s.livePlayback, currentTime: 4.2 }
      }))
    })
    flushRaf()
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(1)

    // Multiple live mutations in the same frame coalesce to a single sync
    act(() => {
      useOutputStore.getState().setBlackout(true)
      useServiceFlowStore.getState().setLiveId('item-1')
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(1)
    act(() => {
      flushRaf()
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(2)
    expect(api.audience.sendSyncPayload.mock.calls[1][0].isBlackout).toBe(true)

    // Window-ready resync triggers immediate sync
    act(() => {
      api.emitWindowReady()
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(3)

    unmount()
    const afterUnmount = api.audience.sendSyncPayload.mock.calls.length
    act(() => {
      useOutputStore.getState().setBlackout(false)
      flushRaf()
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(afterUnmount)
  })

  it('does not let a delayed initial window list override a newer program audio owner', async () => {
    const api = stubApi()
    let notify!: (state: { audience: boolean; stage: boolean; stream: boolean }) => void
    Object.assign(window.api.window, {
      onOutputWindowsChanged: (callback: typeof notify) => {
        notify = callback
        return () => {}
      },
      getOpenOutputWindows: async () => ({
        success: true,
        data: { audience: false, stage: false, stream: false }
      })
    })
    const { unmount } = renderHook(() => useOutputPayloadSync())
    act(() => notify({ audience: true, stage: false, stream: false }))
    await act(async () => {
      await Promise.resolve()
    })
    flushRaf()
    expect(useOutputStore.getState().openOutputWindows.audience).toBe(true)
    expect(api.audience.sendSyncPayload.mock.calls.at(-1)?.[0].muteProgramAudio).toBe(false)
    unmount()
  })

  it('threads live ProjectItem.type into payload template resolution', () => {
    const api = stubApi()
    act(() => {
      useServiceFlowStore.setState({
        items: [{ id: 'song-live', title: 'Hymn', type: 'song' }],
        liveId: 'song-live',
        activeId: 'song-live'
      })
      usePresentationStore.setState({
        liveSlideId: 'song-live-1',
        liveSlides: [{ id: 'song-live-1', text: 'Amazing grace' }]
      })
    })

    renderHook(() => useOutputPayloadSync())

    const payload = api.audience.sendSyncPayload.mock.calls[0][0]
    expect(payload.template.id).toBe(BUILTIN_TEMPLATE_IDS.presentationFullscreen)
  })

  it('re-syncs Audience muteProgramAudio when audioRouting is toggled in settingsStore', () => {
    const api = stubApi()
    const rafQueue: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    act(() => {
      useOutputStore.setState({
        openOutputWindows: { audience: true, stage: false, stream: false }
      })
      useSettingsStore.setState({
        audioRouting: {
          activeProfileId: 'p1',
          profiles: [
            {
              id: 'p1',
              name: 'Default',
              enabled: false,
              channels: []
            }
          ]
        } as unknown as ReturnType<typeof useSettingsStore.getState>['audioRouting']
      })
    })

    renderHook(() => useOutputPayloadSync())
    expect(api.audience.sendSyncPayload.mock.calls[0][0].muteProgramAudio).toBe(false)

    act(() => {
      useSettingsStore.setState({
        audioRouting: {
          activeProfileId: 'p1',
          profiles: [
            {
              id: 'p1',
              name: 'Default',
              enabled: true,
              channels: []
            }
          ]
        } as unknown as ReturnType<typeof useSettingsStore.getState>['audioRouting']
      })
      while (rafQueue.length > 0) rafQueue.shift()?.(0)
    })

    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(2)
    expect(api.audience.sendSyncPayload.mock.calls[1][0].muteProgramAudio).toBe(true)
  })

  it('holds Audience, Stage, and Stream on frozenSnapshot while keeping Blackout and livePlayback live (CLN-22)', () => {
    const api = stubApi()
    act(() => {
      usePresentationStore.setState({
        liveSlides: [{ id: 's1', text: 'On-Air Verse' }],
        liveSlideId: 's1'
      })
      useOutputStore.setState({
        isBlackout: false,
        isLogoOnly: false,
        isClear: false,
        isFrozen: true,
        frozenSnapshot: {
          liveSlides: [{ id: 's1', text: 'On-Air Verse' }],
          liveSlideId: 's1',
          liveOutputText: 'On-Air Verse',
          liveBackgroundMedia: 'on-air.mp4',
          liveId: '',
          itemNotes: null,
          slideNotes: null,
          lyricTracking: null,
          songStructure: null,
          suggestedSlideId: null,
          itemDisplayKey: null
        },
        liveOutputText: 'On-Air Verse'
      })
    })

    renderHook(() => useOutputPayloadSync())
    expect(api.audience.sendSyncPayload.mock.calls[0][0].liveOutputText).toBe('On-Air Verse')
    expect(api.audience.sendSyncPayload.mock.calls[0][0].activeLiveSlide?.id).toBe('s1')

    // Mutate underlying presentation/media stores while frozen
    act(() => {
      usePresentationStore.setState({
        liveSlides: [{ id: 's2', text: 'Edited Draft' }],
        liveSlideId: 's2'
      })
      useMediaStore.setState({
        liveBackgroundMedia: 'other.mp4',
        livePlayback: {
          ...useMediaStore.getState().livePlayback,
          isPlaying: true
        }
      })
      flushRaf()
    })

    const frozenCall = api.audience.sendSyncPayload.mock.calls.at(-1)?.[0]
    expect(frozenCall.liveOutputText).toBe('On-Air Verse')
    expect(frozenCall.activeLiveSlide?.id).toBe('s1')
    expect(frozenCall.liveBackgroundMedia).toBe('on-air.mp4')
    expect(frozenCall.playback?.isPlaying).toBe(true)

    // Blackout still overrides immediately while frozen, and turning it off restores frozen content
    act(() => {
      useOutputStore.getState().setBlackout(true)
      flushRaf()
    })
    expect(api.audience.sendSyncPayload.mock.calls.at(-1)?.[0].isBlackout).toBe(true)

    act(() => {
      useOutputStore.getState().setBlackout(false)
      flushRaf()
    })
    const restoredCall = api.audience.sendSyncPayload.mock.calls.at(-1)?.[0]
    expect(restoredCall.isBlackout).toBe(false)
    expect(restoredCall.liveOutputText).toBe('On-Air Verse')
  })
})
