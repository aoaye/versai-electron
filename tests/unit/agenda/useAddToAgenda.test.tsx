import React from 'react'
import { act, renderHook, waitFor, screen, fireEvent } from '@testing-library/react'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { useAddToAgenda } from '../../../src/renderer/src/agenda/useAddToAgenda'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'

describe('useAddToAgenda multi-select and external drop ingestion (CLN-19)', () => {
  const markDirty = jest.fn()
  const selectItem = jest.fn()

  beforeEach(() => {
    markDirty.mockReset()
    selectItem.mockReset()
    act(() => {
      useServiceFlowStore.setState({ items: [], slidesByItemId: {}, activeId: '', liveId: '' })
      usePresentationStore.setState({ activeSlideId: '', liveSlideId: '', liveSlides: [] })
    })
  })

  function wrapper({ children }: { children: React.ReactNode }): React.ReactElement {
    return <ToastProvider>{children}</ToastProvider>
  }

  it('adds all selected media files sequentially with unique IDs via multi-select picker', async () => {
    const selectFiles = jest.fn().mockResolvedValue({
      success: true,
      data: ['/media/intro.mp4', '/media/loop.png', '/media/postlude.mp3']
    })
    ;(window as unknown as { api: unknown }).api = { fs: { selectFiles } }

    const { result } = renderHook(() => useAddToAgenda({ markDirty, selectItem }), { wrapper })

    act(() => {
      result.current.addFromToolbar('media-file')
    })

    await waitFor(() => {
      expect(useServiceFlowStore.getState().items).toHaveLength(3)
    })

    const items = useServiceFlowStore.getState().items
    expect(items.map((i) => i.title)).toEqual(['intro', 'loop', 'postlude'])
    expect(items.map((i) => i.mediaType)).toEqual(['video', 'image', 'audio'])
    expect(new Set(items.map((i) => i.id)).size).toBe(3)
  })

  it('adds all selected document files sequentially via multi-select picker', async () => {
    const selectFiles = jest.fn().mockResolvedValue({
      success: true,
      data: ['/docs/first.txt', '/docs/second.txt']
    })
    const readFile = jest
      .fn()
      .mockResolvedValueOnce({ success: true, data: 'Line one\n\nLine two' })
      .mockResolvedValueOnce({ success: true, data: 'Line three' })
    ;(window as unknown as { api: unknown }).api = { fs: { selectFiles, readFile } }

    const { result } = renderHook(() => useAddToAgenda({ markDirty, selectItem }), { wrapper })

    act(() => {
      result.current.addFromToolbar('document-file')
    })

    await waitFor(() => {
      expect(useServiceFlowStore.getState().items).toHaveLength(2)
    })

    const items = useServiceFlowStore.getState().items
    expect(items.map((i) => i.title)).toEqual(['first', 'second'])
    expect(new Set(items.map((i) => i.id)).size).toBe(2)
  })

  it('ingests supported dropped media & documents and warns on unsupported files without blocking valid ones', async () => {
    const readFile = jest.fn().mockResolvedValue({ success: true, data: 'Welcome slide' })
    ;(window as unknown as { api: unknown }).api = { fs: { readFile } }

    const { result } = renderHook(() => useAddToAgenda({ markDirty, selectItem }), { wrapper })

    await act(async () => {
      await result.current.addDroppedFiles([
        '/media/countdown.mp4',
        '/tmp/malware.exe',
        '/docs/welcome.txt'
      ])
    })

    const items = useServiceFlowStore.getState().items
    expect(items.map((i) => i.title)).toEqual(['countdown', 'welcome'])
    expect(items.map((i) => i.type)).toEqual(['media', 'presentation'])
  })
})

describe('pending Agenda additions', () => {
  function setup(): {
    add: ReturnType<typeof useAddToAgenda>
    markDirty: jest.Mock
    selectItem: jest.Mock
    logRecentUsage: jest.Mock
    readFile: jest.Mock
    selectFiles: jest.Mock
  } {
    const markDirty = jest.fn()
    const selectItem = jest.fn()
    const logRecentUsage = jest.fn().mockResolvedValue({ success: true })
    const getById = jest.fn().mockResolvedValue({
      success: true,
      data: { id: 's', title: 'Hymn', lyrics: 'Verse 1\nOpening line' }
    })
    const readFile = jest.fn().mockResolvedValue({ success: true, data: 'Opening words' })
    const selectFiles = jest
      .fn()
      .mockResolvedValue({ success: true, data: ['/first.txt', '/next.txt'] })
    ;(window as unknown as { api: unknown }).api = {
      songs: { logRecentUsage, getById },
      fs: { readFile, selectFiles }
    }
    useServiceFlowStore.getState().loadDraft({ items: [], slidesByItemId: {}, activeId: '' })
    usePresentationStore.setState({ liveSlideId: 'held' })
    const { result } = renderHook(() => useAddToAgenda({ markDirty, selectItem }), {
      wrapper: ToastProvider
    })
    return { add: result.current, markDirty, selectItem, logRecentUsage, readFile, selectFiles }
  }
  const song = { id: 's', title: 'Hymn' } as Parameters<
    ReturnType<typeof useAddToAgenda>['addSong']
  >[0]
  const flow = useServiceFlowStore.getState
  function replace(): void {
    flow().loadDraft({
      items: [{ id: 'new', type: 'other', title: 'Replacement' }],
      activeId: 'new',
      slidesByItemId: {}
    })
  }
  it('keeps a scripture inserted during hydration and undoes only the song', async () => {
    const { add, selectItem } = setup()
    await act(async () => {
      const pending = add.addSong(song)
      add.addScripture('John', [{ id: 'verse', text: 'Verse' }], undefined, 'never')
      await pending
    })
    expect(flow().items.map((i) => i.title)).toEqual(['John', 'Hymn'])
    expect(selectItem).not.toHaveBeenCalled()
    flow().undo()
    expect(flow().items.map((i) => i.title)).toEqual(['John'])
    expect(flow().slidesByItemId[flow().items[0]!.id]?.[0]?.text).toBe('Verse')
    expect(usePresentationStore.getState().liveSlideId).toBe('held')
  })

  it('uses the latest ordering and selection without reviving a removed row', async () => {
    const { add, selectItem } = setup()
    const rows = ['A', 'B', 'C'].map((id) => ({ id, title: id, type: 'other' as const }))
    flow().loadDraft({ items: rows, activeId: 'A', slidesByItemId: {} })
    await act(async () => {
      const pending = add.addSong(song)
      flow().setItems([rows[2]!, rows[1]!])
      flow().setActiveId('C')
      await pending
    })
    expect(flow().items.map((i) => i.title)).toEqual(['C', 'Hymn', 'B'])
    expect(flow().activeId).toBe('C')
    expect(selectItem).not.toHaveBeenCalled()
  })
  it('does not dirty, select or log a song on plan replacement', async () => {
    const { add, markDirty, selectItem, logRecentUsage } = setup()
    await act(async () => {
      const pending = add.addSong(song)
      replace()
      await pending
    })
    expect(flow().items.map((i) => i.id)).toEqual(['new'])
    expect(markDirty).not.toHaveBeenCalled()
    expect(selectItem).not.toHaveBeenCalled()
    expect(logRecentUsage).not.toHaveBeenCalled()
    expect(await screen.findByText(/Pending additions were canceled/)).toBeTruthy()
  })
  it('keeps concurrent additions of the same song distinct', async () => {
    const { add, selectItem } = setup()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(12345)
    try {
      await act(async () => {
        await Promise.all([add.addSong(song), add.addSong(song)])
      })
      expect(new Set(flow().items.map((i) => i.id)).size).toBe(2)
      expect(Object.keys(flow().slidesByItemId)).toHaveLength(2)
      expect(selectItem).toHaveBeenCalledTimes(1)
    } finally {
      clock.mockRestore()
    }
  })
  it('stops a mixed batch on replacement during the first document', async () => {
    const { add, readFile, markDirty } = setup()
    await act(async () => {
      const pending = add.addDroppedFiles(['/first.txt', '/next.txt', '/end.png'])
      replace()
      await pending
    })
    expect(readFile).toHaveBeenCalledTimes(1)
    expect(flow().items.map((i) => i.id)).toEqual(['new'])
    expect(markDirty).not.toHaveBeenCalled()
    expect(await screen.findByText(/Pending additions were canceled/)).toBeTruthy()
  })
  it.each(['document-file', 'media-file'] as const)(
    'captures the target before the %s picker',
    async (type) => {
      const { add, readFile, markDirty } = setup()
      await act(async () => {
        add.addFromToolbar(type)
        replace()
      })
      expect(readFile).not.toHaveBeenCalled()
      expect(markDirty).not.toHaveBeenCalled()
      expect(flow().items.map((i) => i.id)).toEqual(['new'])
      expect(await screen.findByText(/Pending additions were canceled/)).toBeTruthy()
    }
  )
  it('leaves picker cancellation silent', async () => {
    const { add, selectFiles, markDirty } = setup()
    selectFiles.mockResolvedValue({ success: true, data: [] })
    await act(async () => {
      add.addFromToolbar('document-file')
      replace()
    })
    expect(markDirty).not.toHaveBeenCalled()
    expect(screen.queryByText(/Pending additions were canceled/)).toBeNull()
  })

  it('explains cancellation after dismissed progress without prompting over another plan', async () => {
    const { add, readFile, markDirty } = setup()
    let finish!: () => void
    const parseForAgenda = jest.fn(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              success: true,
              data: {
                slides: [{ id: 'one', text: 'Title' }],
                visualSource: 'text-only',
                importType: 'pptx'
              }
            })
        })
    )
    Object.assign(window.api, { slides: { parseForAgenda } })
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)
    try {
      let pending!: Promise<void>
      act(() => {
        pending = add.addDroppedFiles(['/plan.pptx', '/next.txt'])
      })
      fireEvent.click(await screen.findByLabelText('Dismiss notification'))
      replace()
      await act(async () => {
        finish()
        await pending
      })
      expect(confirm).not.toHaveBeenCalled()
      expect(readFile).not.toHaveBeenCalled()
      expect(markDirty).not.toHaveBeenCalled()
      expect(await screen.findByText(/Pending additions were canceled/)).toBeTruthy()
    } finally {
      confirm.mockRestore()
    }
  })
})
