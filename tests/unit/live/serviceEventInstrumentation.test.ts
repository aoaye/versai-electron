/**
 * @jest-environment jsdom
 */
import { TextEncoder } from 'node:util'
import { act } from 'react'
import { createLyricTrackingCoordinator } from '../../../src/shared/lyricTracking/coordinator'
import {
  expandServiceTemplate,
  PRESET_TEMPLATES
} from '../../../src/renderer/src/templates/presetTemplates'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useServiceEventStore } from '../../../src/renderer/src/stores/serviceEventStore'
import { useServiceRecordingStore } from '../../../src/renderer/src/stores/serviceRecordingStore'
import { previewLibrarySlideDeck } from '../../../src/renderer/src/documents/documentPresentationBridge'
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

Object.assign(globalThis, { TextEncoder })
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
    await act(async () => applyAgendaItemLive(slides, 'song-a', false))
    appendBatch.mockClear()
    await act(async () => applyAgendaItemLive(slides, 'song-b', false))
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

it('records ad hoc scripture identity and provenance on take and advance', async () => {
  const { appendBatch } = mockServiceEventsApi()
  const scriptureSlides = slides.map((slide, i) => ({
    ...slide,
    scripture: {
      arrangement: 'stacked' as const,
      primary: { label: 'WEB', reference: 'John 3:' + (16 + i), text: slide.text }
    }
  }))
  await act(async () => {
    applyDoubleClickSlideLive(scriptureSlides, 's1', '')
  })
  await act(async () => {
    recordLiveSlideChange({ action: 'next', liveId: '', slide: scriptureSlides[1] })
  })
  for (const i of [0, 1]) {
    const ref = 'John 3:' + (16 + i)
    expect(appendBatch.mock.calls[i][1]).toEqual([
      expect.objectContaining({ eventType: 'OPERATOR_ACTION' }),
      {
        eventType: 'AGENDA_ITEM_DISPLAYED',
        source: 'OPERATOR',
        payload: {
          payloadVersion: 1,
          itemId: 'scripture:' + ref,
          title: ref,
          itemType: 'scripture',
          triggerSource: 'manual_search'
        }
      },
      expect.objectContaining({
        eventType: 'SLIDE_DISPLAYED',
        payload: expect.objectContaining({ slideId: slides[i].id })
      })
    ])
  }
})

describe('live songs outside the agenda', () => {
  type Fact = { eventType: string; payload: { title?: string; itemId?: string; slideId?: string } }
  function setup(): {
    take: (id: string, kind?: 'document' | 'transient') => void
    facts: () => Fact[]
    bindLiveSong: jest.Mock
    getById: jest.Mock<
      Promise<{ success: boolean; data: { id: string; lyrics: string } }>,
      [string]
    >
  } {
    const { appendBatch } = mockServiceEventsApi()
    const bindLiveSong = jest.fn().mockResolvedValue({ success: true })
    const unbindLiveSong = jest.fn().mockResolvedValue({ success: true })
    const getById = jest.fn(async (id: string) => ({
      success: true,
      data: { id, lyrics: 'Verse ' + id }
    }))
    Object.assign(window.api, {
      lyricTracking: { bindLiveSong, unbindLiveSong },
      songs: { getById }
    })
    const take = (id: string, kind: 'document' | 'transient' = 'transient'): void => {
      const state = usePresentationStore.getState()
      state.setPreviewSource({
        sourceId: kind === 'document' ? 'session' : id,
        resourceId: id,
        title: 'Song ' + id,
        kind,
        documentKind: kind === 'document' ? 'song' : undefined,
        songVersionId: 'pinned-' + id,
        capturedAt: 1,
        sourceRevision: '1'
      })
      state.setTransientPreviewSlides(slides.map((s) => ({ ...s, generatedContentType: 'song' })))
      state.setActiveSlideId('s1')
      state.goLive()
    }
    const facts = (): Fact[] => appendBatch.mock.calls.flatMap((call) => call[1])
    return { take, bindLiveSong, getById, facts }
  }
  it.each([true, false])(
    'orders song boundaries behind the pending write (saved %s)',
    async (saved) => {
      const { take, facts, bindLiveSong } = setup()
      let release!: () => void
      const append = window.api.serviceEvents.appendBatch as jest.Mock
      append.mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return { success: saved, error: { message: 'Database busy' } }
      })
      await act(async () => take('a'))
      await act(async () => take('a'))
      expect(bindLiveSong).toHaveBeenCalledTimes(2)
      expect(append).toHaveBeenCalledTimes(1)
      await act(async () => release())
      if (!saved) expect(useServiceEventStore.getState().lastError).toBe('Database busy')
      await act(async () => take('b'))
      const persisted = saved
        ? facts()
        : (append.mock.calls.slice(1).flatMap((call) => call[1]) as Fact[])
      expect(
        persisted
          .filter((e) => e.eventType.startsWith('SONG_'))
          .map((e) => [e.eventType, e.payload.itemId])
      ).toEqual([
        ['SONG_STARTED', 'song:a'],
        ['SONG_ENDED', 'song:a'],
        ['SONG_STARTED', 'song:b']
      ])
    }
  )
  it('does not end an unrecorded song after a rejected write', async () => {
    const { take, facts } = setup()
    const append = window.api.serviceEvents.appendBatch as jest.Mock
    append.mockRejectedValueOnce(new Error('Offline'))
    await act(async () => take('a'))
    expect(useServiceEventStore.getState().lastError).toMatch(/append/)
    append.mockClear()
    await act(async () => take('b'))
    expect(
      facts()
        .filter((e) => e.eventType.startsWith('SONG_'))
        .map((e) => e.eventType)
    ).toEqual(['SONG_STARTED'])
  })

  it.each([1000, 1735000000000])(
    'binds Opening Hymn directly from the Full Church Service template and honors explicit links at %s',
    async (now) => {
      const { getById, bindLiveSong } = setup()
      const { items, slidesByItemId } = expandServiceTemplate(
        PRESET_TEMPLATES.find((t) => t.id === 'full-church-service')!,
        now
      )
      const hymn = items.find((item) => item.title === 'Opening Hymn')!
      const deck = slidesByItemId[hymn.id]
      useServiceFlowStore.setState({ items, slidesByItemId })
      await act(async () => applyAgendaItemLive(deck, hymn.id, false))
      expect(getById).not.toHaveBeenCalled()
      expect(bindLiveSong).toHaveBeenCalledWith(
        expect.objectContaining({ songId: hymn.id, lyrics: deck.map((s) => s.text).join('\n\n') })
      )
      for (const itemId of [hymn.id, 'copied']) {
        const session = createLyricTrackingCoordinator().bindLiveSong({
          ...bindLiveSong.mock.calls[0][0],
          itemId,
          initialSlideId: deck[1].id
        })
        const doc = session.document!
        expect(
          doc.slides.map((slide) => slide.lineIds.map((id) => doc.linesById[id].displayText))
        ).toEqual([
          ['Opening Hymn', 'Verse 1 text...'],
          ['Chorus', 'Chorus text...']
        ])
        expect(session.tracker?.slideId).toBe(deck[1].id)
      }
      useServiceFlowStore.setState({ items: [{ ...hymn, librarySongId: '42' }] })
      await act(async () => applyAgendaItemLive(deck, hymn.id, false))
      expect(getById).toHaveBeenCalledWith('42', undefined)
    }
  )

  it('takes a library slide deck with copied song markup without starting a song', async () => {
    const { facts, bindLiveSong } = setup()
    await act(async () => {
      previewLibrarySlideDeck({
        id: 'deck-1',
        title: 'Welcome',
        content: JSON.stringify({
          slides: [{ id: 'd1', text: 'Hi', generatedContentType: 'song' }]
        }),
        createdAt: new Date(),
        updatedAt: new Date()
      })
      usePresentationStore.getState().goLive()
    })
    expect(facts().map((e) => e.eventType)).toEqual(['OPERATOR_ACTION', 'SLIDE_DISPLAYED'])
    expect(bindLiveSong).not.toHaveBeenCalled()
  })

  it('logs a song and releases stale tracking if lyrics are empty or unavailable', async () => {
    const { take, facts, bindLiveSong, getById } = setup()
    await act(async () => applyAgendaItemLive([{ id: 'empty', text: ' ' }], 'song-a', false))
    getById.mockRejectedValueOnce(new Error('Deleted'))
    await act(async () => take('removed'))
    expect(
      facts()
        .filter((e) => e.eventType === 'SONG_STARTED')
        .map((e) => e.payload.itemId)
    ).toEqual(['song-a', 'song:removed'])
    expect(bindLiveSong).not.toHaveBeenCalled()
    expect(window.api.lyricTracking.unbindLiveSong).toHaveBeenCalledTimes(2)
    expect(window.api.lyricTracking.unbindLiveSong).toHaveBeenCalledWith('lyrics_unavailable')
  })

  it.each(['song-a', 'song-b'])(
    'starts %s independently when the prior service leaves an Agenda song on screen',
    async (id) => {
      const { facts } = setup()
      await act(async () => applyAgendaItemLive(slides, 'song-a', false))
      expect(useServiceFlowStore.getState().liveId).toBe('song-a')
      const offset = facts().length
      useServiceEventStore.setState({ openRun: null })
      await useServiceEventStore
        .getState()
        .startRun({ startSource: 'EXPLICIT', title: 'New service' })
      await act(async () => applyAgendaItemLive(slides, id, false))
      expect(
        facts()
          .slice(offset)
          .filter((e) => e.eventType.startsWith('SONG_'))
          .map((e) => [e.eventType, e.payload.itemId])
      ).toEqual([['SONG_STARTED', id]])
    }
  )

  it('backfills once after retrying recording on a newly active service', async () => {
    const { take, facts, bindLiveSong } = setup()
    useSettingsStore.setState({ promptBeforeAutoStartService: true })
    const original = useServiceRecordingStore.getState()
    let attempts = 0
    useServiceRecordingStore.setState({
      startRecording: async () => {
        attempts++
        useServiceRecordingStore.setState({ lastError: attempts === 1 ? 'No microphone' : null })
        return attempts > 1
      }
    })
    try {
      await act(async () => take('a'))
      const prompt = useServiceStartPromptStore.getState()
      prompt.setRecordAudio(true)
      await act(async () => {
        expect(await prompt.confirm()).toBe(false)
      })
      expect(facts()).toEqual([])
      expect(bindLiveSong).not.toHaveBeenCalled()
      await act(async () => {
        expect(await prompt.confirm()).toBe(true)
      })
      expect(attempts).toBe(2)
      expect(bindLiveSong).toHaveBeenCalledTimes(1)
      expect(facts().map((e) => e.eventType)).toEqual([
        'SONG_STARTED',
        'AGENDA_ITEM_DISPLAYED',
        'SLIDE_DISPLAYED'
      ])
    } finally {
      useServiceRecordingStore.setState(original)
    }
  })

  it('invalidates pending lookups on service end even if the same run is restored', async () => {
    const { take, getById, bindLiveSong, facts } = setup()
    let release!: () => void
    getById.mockImplementationOnce(async (id) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { success: true, data: { id, lyrics: 'Late' } }
    })
    await act(async () => take('a'))
    const openRun = useServiceEventStore.getState().openRun
    useServiceEventStore.setState({ openRun: null })
    useServiceEventStore.setState({ openRun })
    await act(async () => release())
    expect(bindLiveSong).not.toHaveBeenCalled()
    expect(facts()).toEqual([])
    await act(async () => take('b'))
    expect(facts().some((e) => e.eventType === 'SONG_ENDED')).toBe(false)
  })
  it('never inherits the last scripture and ends a song once when switching or leaving', async () => {
    const { take, bindLiveSong, facts } = setup()
    await act(async () => applyAgendaItemLive(slides, 'scripture-1', false))
    await act(async () => take('a'))
    await act(async () => take('a'))
    await act(async () => take('b', 'document'))
    expect(window.api.songs.getById).toHaveBeenLastCalledWith('b', { versionId: 'pinned-b' })
    await act(async () => applyDoubleClickSlideLive(slides, 's1', ''))
    expect(
      facts()
        .filter((e) => e.eventType.startsWith('SONG_'))
        .map((e) => [e.eventType, e.payload.itemId])
    ).toEqual([
      ['SONG_STARTED', 'song:a'],
      ['SONG_ENDED', 'song:a'],
      ['SONG_STARTED', 'song:b'],
      ['SONG_ENDED', 'song:b']
    ])
    expect(
      facts()
        .filter((e) => e.eventType === 'AGENDA_ITEM_DISPLAYED')
        .map((e) => e.payload.itemId)
    ).toEqual(['scripture-1', 'song:a', 'song:a', 'song:b'])
    expect(bindLiveSong).toHaveBeenLastCalledWith(
      expect.objectContaining({ songId: 'b', itemId: 'song:b', initialSlideId: 's1' })
    )
  })
  it('does not re-anchor or log per-output lyric steps, only real slide changes', async () => {
    const { facts, bindLiveSong } = setup()
    const outputs = useSettingsStore.getState().outputs
    try {
      useSettingsStore.setState({
        outputs: {
          ...outputs,
          audience: { ...outputs.audience, enabled: true, maxLinesPerSlide: 2 },
          stage: { ...outputs.stage, enabled: true, maxLinesPerSlide: 4 }
        }
      })
      const deck = [
        { id: 'one:p0', sourceSlideId: 'one', text: 'Line A\nLine B\nLine C\nLine D' },
        { id: 'two', text: 'Next' }
      ]
      await act(async () => applyAgendaItemLive(deck, 'song-a', false))
      const steps = (): (string | undefined)[] =>
        facts()
          .filter((e) => e.eventType === 'SLIDE_DISPLAYED')
          .map((e) => e.payload.slideId)
      const { nextSlide, prevSlide } = usePresentationStore.getState()
      const initialCount = facts().length
      await act(async () => nextSlide())
      expect(usePresentationStore.getState()).toMatchObject({ liveSlideId: 'one:p0', lyricStep: 1 })
      await act(async () => prevSlide())
      expect(usePresentationStore.getState()).toMatchObject({ liveSlideId: 'one:p0', lyricStep: 0 })
      expect(facts()).toHaveLength(initialCount)
      await act(async () => nextSlide())
      await act(async () => nextSlide())
      expect(usePresentationStore.getState()).toMatchObject({ liveSlideId: 'two', lyricStep: 0 })
      await act(async () => prevSlide())
      expect(usePresentationStore.getState()).toMatchObject({ liveSlideId: 'one:p0', lyricStep: 1 })
      expect(steps()).toEqual(['one:p0', 'two', 'one:p0'])
      expect(bindLiveSong).toHaveBeenCalledTimes(1)
    } finally {
      useSettingsStore.setState({ outputs })
      usePresentationStore.setState({ lyricStep: 0 })
    }
  })
  it('binds an inline agenda song using the actual slide text', async () => {
    const { bindLiveSong, getById } = setup()
    await act(async () => applyAgendaItemLive(slides, 'song-a', false))
    expect(bindLiveSong).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'song-a', lyrics: 'First\n\nSecond' })
    )
    expect(getById).not.toHaveBeenCalled()
  })
  it('ignores a stale library lookup and appends the current advance after binding', async () => {
    const { take, getById, facts, bindLiveSong } = setup()
    let release!: () => void
    getById.mockImplementationOnce(async (id) => {
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { success: true, data: { id, lyrics: 'Late' } }
    })
    await act(async () => take('a'))
    await act(async () => {
      take('b')
      usePresentationStore.getState().nextSlide()
    })
    await act(async () => release())
    expect(bindLiveSong).toHaveBeenCalledTimes(1)
    expect(
      facts()
        .filter((e) => e.eventType === 'SLIDE_DISPLAYED')
        .map((e) => [e.payload.itemId, e.payload.slideId])
    ).toEqual([
      ['song:b', 's1'],
      ['song:b', 's2']
    ])
    expect(facts().filter((e) => e.eventType === 'AGENDA_ITEM_DISPLAYED')).toHaveLength(1)
  })
  it.each([false, true])(
    'backfills only the current live song once on confirmation with active run %s',
    async (active) => {
      const { take, facts, bindLiveSong } = setup()
      useSettingsStore.setState({ promptBeforeAutoStartService: true })
      await act(async () => {
        take('a')
        take('b')
        usePresentationStore.getState().nextSlide()
      })
      expect(facts()).toEqual([])
      if (active)
        await useServiceEventStore
          .getState()
          .startRun({ startSource: 'EXPLICIT', title: 'Started' })
      const prompt = useServiceStartPromptStore.getState()
      prompt.setRecordAudio(false)
      await act(async () => {
        expect(await prompt.confirm()).toBe(true)
      })
      expect(bindLiveSong).toHaveBeenCalledTimes(1)
      expect(facts().map((e) => e.eventType)).toEqual([
        'SONG_STARTED',
        'AGENDA_ITEM_DISPLAYED',
        'SLIDE_DISPLAYED'
      ])
      expect(facts()[2].payload).toMatchObject({ itemId: 'song:b', slideId: 's2' })
    }
  )
  it('drops the deferred take after cancel even on a later explicit start', async () => {
    const { take, facts, bindLiveSong } = setup()
    useSettingsStore.setState({ promptBeforeAutoStartService: true })
    await act(async () => take('a'))
    const prompt = useServiceStartPromptStore.getState()
    prompt.close()
    prompt.openPrompt({ trigger: 'explicit', defaultRecord: false })
    await act(async () => {
      await prompt.confirm()
    })
    expect(facts()).toEqual([])
    expect(bindLiveSong).not.toHaveBeenCalled()
  })
})
