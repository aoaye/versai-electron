import { act, renderHook } from '@testing-library/react'
import { useAutosaveSession } from '../../../src/renderer/src/autosave/useAutosaveSession'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useUIStore } from '../../../src/renderer/src/stores/uiStore'

describe('useAutosaveSession', () => {
  const autosave = jest.fn().mockResolvedValue({ success: true })

  beforeEach(() => {
    jest.clearAllMocks()
    window.api = {
      project: { autosave }
    } as unknown as typeof window.api
    act(() => {
      useUIStore.setState({ isReady: true })
      useServiceFlowStore.getState().setItems([], true)
    })
  })

  afterEach(() => {
    act(() => {
      useUIStore.setState({ isReady: false })
    })
  })

  it('writes on item changes and disposes subscriptions on unmount', async () => {
    const onStatus = jest.fn()
    const { unmount } = renderHook(() => useAutosaveSession({ activeProject: null, onStatus }))

    act(() => {
      useServiceFlowStore.getState().setItems([{ id: 'a', type: 'song', title: 'Song' }], true)
    })

    await act(async () => {
      await Promise.resolve()
    })
    expect(autosave).toHaveBeenCalled()

    unmount()
    autosave.mockClear()
    act(() => {
      useServiceFlowStore.getState().setItems([{ id: 'b', type: 'song', title: 'Other' }], true)
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(autosave).not.toHaveBeenCalled()
  })
})
