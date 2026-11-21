import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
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
