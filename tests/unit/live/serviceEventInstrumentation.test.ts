/**
 * @jest-environment jsdom
 */
import { act } from 'react'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useServiceEventStore } from '../../../src/renderer/src/stores/serviceEventStore'
import { useMediaStore } from '../../../src/renderer/src/stores/mediaStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { useServiceStartPromptStore } from '../../../src/renderer/src/stores/serviceStartPromptStore'
import {
  applyAgendaItemLive,
  applyDoubleClickSlideLive
} from '../../../src/renderer/src/live/goLiveSequences'
import {
  ensureServiceRunForFallback,
  ensureServiceRunForLive,
  recordLiveSlideChange
} from '../../../src/renderer/src/live/serviceEventInstrumentation'

const slides = [
  { id: 's1', text: 'First' },
  { id: 's2', text: 'Second' }
]

function mockServiceEventsApi(): {
  startRun: jest.Mock
  appendBatch: jest.Mock
  getOpenRun: jest.Mock
} {
  const startRun = jest.fn(async (input: { title: string; startSource: string }) => ({
    success: true,
    data: {
      id: 'run-1',
      planId: null,
      title: input.title,
      startedAt: new Date(),
      endedAt: null,
      startSource: input.startSource,
      status: 'ACTIVE',
      createdAt: new Date()
    }
  }))
  const appendBatch = jest.fn(async () => ({ success: true, data: [] }))
  const getOpenRun = jest.fn(async () => ({ success: true, data: null }))
  ;(window as unknown as { api: unknown }).api = {
    serviceEvents: {
      startRun,
      endRun: jest.fn(),
      discardRun: jest.fn(),
      append: jest.fn(),
      appendBatch,
      getOpenRun,
      list: jest.fn()
    }
  }
  return { startRun, appendBatch, getOpenRun }
}

beforeEach(() => {
  mockServiceEventsApi()
  act(() => {
    usePresentationStore.setState({
      slides: [],
      activeSlideId: '',
      liveSlides: [],
      liveSlideId: '',
      autoAdvanceTimeoutId: null
    })
    useOutputStore.setState({
      liveOutputText: '',
      isBlackout: false,
      isLogoOnly: false,
      isClear: false,
      outputMode: 'live'
    })
    useServiceFlowStore.setState({
      liveId: '',
      activeId: '',
      items: [
        { id: 'song-a', type: 'song', title: 'Song A' },
        { id: 'song-b', type: 'song', title: 'Song B' },
        { id: 'scripture-1', type: 'scripture', title: 'John 3:16' }
      ]
    })
    useMediaStore.setState({
      previewBackgroundMedia: '',
      liveBackgroundMedia: ''
    })
    useServiceEventStore.setState({
      openRun: null,
      fallbackNotice: null,
      elapsedMs: 0,
      lastError: null,
      planTitleHint: 'Sunday Plan',
      planIdHint: 'plan-1'
    })
    useSettingsStore.setState({ promptBeforeAutoStartService: false })
    useServiceStartPromptStore.setState({ open: false, trigger: null })
  })
})

describe('service event instrumentation', () => {
  it('does not start a run or append when only preview slide id changes', async () => {
    const { startRun, appendBatch } = mockServiceEventsApi()
    act(() => {
      usePresentationStore.getState().setActiveSlideId('s2')
    })
    await Promise.resolve()
    expect(startRun).not.toHaveBeenCalled()
    expect(appendBatch).not.toHaveBeenCalled()
  })

  it('creates a FIRST_LIVE fallback and batches operator + song + slide facts on live take', async () => {
    const { startRun, appendBatch } = mockServiceEventsApi()
    act(() => {
      applyAgendaItemLive(slides, 'song-a', false)
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(startRun).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Sunday Plan',
        planId: 'plan-1',
        startSource: 'FIRST_LIVE'
      })
    )
    expect(useServiceEventStore.getState().fallbackNotice).toMatch(/went Live/i)
    expect(appendBatch).toHaveBeenCalled()
    const [, events] = appendBatch.mock.calls[0]
    expect(events.map((e: { eventType: string }) => e.eventType)).toEqual([
      'OPERATOR_ACTION',
      'SONG_STARTED',
      'AGENDA_ITEM_DISPLAYED',
      'SLIDE_DISPLAYED'
    ])
  })

  it('emits SONG_ENDED then SONG_STARTED when live song changes', async () => {
    const { appendBatch } = mockServiceEventsApi()
    act(() => {
      useServiceEventStore.setState({
        openRun: {
          id: 'run-1',
          planId: null,
          title: 'Active',
          startedAt: new Date(),
          endedAt: null,
          startSource: 'EXPLICIT',
          status: 'ACTIVE',
          createdAt: new Date()
        }
      })
      useServiceFlowStore.setState({ liveId: 'song-a' })
    })

    act(() => {
      applyAgendaItemLive(slides, 'song-b', false)
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    const [, events] = appendBatch.mock.calls[0]
    const types = events.map((e: { eventType: string }) => e.eventType)
    expect(types).toContain('SONG_ENDED')
    expect(types).toContain('SONG_STARTED')
    expect(types.indexOf('SONG_ENDED')).toBeLessThan(types.indexOf('SONG_STARTED'))
  })

  it('recordLiveSlideChange awaits ensure and still emits when run starts async', async () => {
    const { startRun, appendBatch } = mockServiceEventsApi()
    act(() => {
      recordLiveSlideChange({ action: 'next', liveId: 'song-a', slide: slides[1] })
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(startRun).toHaveBeenCalled()
    expect(appendBatch).toHaveBeenCalled()
  })

  it('recordLiveSlideChange does not start over an INTERRUPTED open run', async () => {
    const { startRun, appendBatch } = mockServiceEventsApi()
    act(() => {
      useServiceEventStore.setState({
        openRun: {
          id: 'run-interrupted',
          planId: null,
          title: 'Old',
          startedAt: new Date(),
          endedAt: null,
          startSource: 'EXPLICIT',
          status: 'INTERRUPTED',
          createdAt: new Date()
        }
      })
      recordLiveSlideChange({ action: 'next', liveId: 'song-a', slide: slides[1] })
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(startRun).not.toHaveBeenCalled()
    expect(appendBatch).not.toHaveBeenCalled()
  })

  it('recordLiveTransition no-ops when start fails (failed transition path)', async () => {
    const api = mockServiceEventsApi()
    api.startRun.mockResolvedValueOnce({
      success: false,
      error: { message: 'boom' }
    })
    await ensureServiceRunForLive({ title: 'x' })
    expect(useServiceEventStore.getState().openRun).toBeNull()
    expect(api.appendBatch).not.toHaveBeenCalled()
  })

  it('ensureServiceRunForFallback uses RECORDING / TRANSCRIPTION start sources', async () => {
    const { startRun } = mockServiceEventsApi()
    ensureServiceRunForFallback('RECORDING')
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(startRun).toHaveBeenCalledWith(expect.objectContaining({ startSource: 'RECORDING' }))

    act(() => {
      useServiceEventStore.setState({ openRun: null })
    })
    const api2 = mockServiceEventsApi()
    ensureServiceRunForFallback('TRANSCRIPTION')
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(api2.startRun).toHaveBeenCalledWith(
      expect.objectContaining({ startSource: 'TRANSCRIPTION' })
    )
  })

  it('opens unified ServiceStartDialog on FIRST_LIVE / TRANSCRIPTION when promptBeforeAutoStartService is true (UI-20)', async () => {
    useSettingsStore.setState({ promptBeforeAutoStartService: true })
    const { startRun } = mockServiceEventsApi()

    const runId = await ensureServiceRunForLive({ startSource: 'FIRST_LIVE', title: 'Sunday' })
    expect(runId).toBeNull()
    expect(startRun).not.toHaveBeenCalled()
    expect(useServiceStartPromptStore.getState().open).toBe(true)
    expect(useServiceStartPromptStore.getState().trigger).toBe('auto-live')

    act(() => {
      useServiceStartPromptStore.getState().close()
    })
    ensureServiceRunForFallback('TRANSCRIPTION')
    expect(useServiceStartPromptStore.getState().open).toBe(true)
    expect(useServiceStartPromptStore.getState().trigger).toBe('auto-transcription')
  })

  it('applyDoubleClickSlideLive still takes the clicked slide while recording', async () => {
    mockServiceEventsApi()
    act(() => {
      usePresentationStore.setState({ activeSlideId: 's1' })
      applyDoubleClickSlideLive(slides, 's2', 'song-a')
    })
    expect(usePresentationStore.getState().liveSlideId).toBe('s2')
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
  })

  it('output mode changes only append when a run is ACTIVE', () => {
    const { appendBatch } = mockServiceEventsApi()
    act(() => {
      useOutputStore.getState().setBlackout(true)
    })
    expect(appendBatch).not.toHaveBeenCalled()

    act(() => {
      useServiceEventStore.setState({
        openRun: {
          id: 'run-1',
          planId: null,
          title: 'Active',
          startedAt: new Date(),
          endedAt: null,
          startSource: 'EXPLICIT',
          status: 'ACTIVE',
          createdAt: new Date()
        }
      })
      useOutputStore.getState().setLogoOnly(true)
    })
    expect(appendBatch).toHaveBeenCalled()
    const [, events] = appendBatch.mock.calls[0]
    expect(events.map((e: { eventType: string }) => e.eventType)).toEqual([
      'OPERATOR_ACTION',
      'OUTPUT_MODE_CHANGED'
    ])
  })
})
