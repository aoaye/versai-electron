import type { DocumentRecoveryDraft } from '../../../src/shared/documentSessionRecovery'
import { useRecoveryDraft, readDraft } from '../../../src/renderer/src/documents/useRecoveryDraft'
import { useDocumentWorkspaceStore } from '../../../src/renderer/src/stores/documentWorkspaceStore'
import { AUTOSAVE_DEBOUNCE_MS } from '../../../src/renderer/src/autosave/engine'
import { act, renderHook } from '@testing-library/react'
import { useAutosaveSession } from '../../../src/renderer/src/autosave/useAutosaveSession'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { useUIStore } from '../../../src/renderer/src/stores/uiStore'

describe('useAutosaveSession', () => {
  const activeProjectRef = { current: null }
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
    const { unmount } = renderHook(() => useAutosaveSession({ activeProjectRef, onStatus }))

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

  it('debounces revisions in an already dirty background session and releases the cached draft on discard', async () => {
    jest.useFakeTimers()
    const store = useDocumentWorkspaceStore.getState()
    try {
      const id = await store.openDocument({ kind: 'song', unsavedToken: 'first' })
      await store.openDocument({ kind: 'song', unsavedToken: 'second' })
      const draft = (title: string): jest.Mock<DocumentRecoveryDraft, []> =>
        jest.fn(() => ({ kind: 'song' as const, title, payload: title.repeat(40000) }))
      const first = draft('First')
      const latest = draft('Second')
      const { rerender, unmount } = renderHook(
        (reader: typeof first) => {
          useAutosaveSession({ activeProjectRef, onStatus: jest.fn() })
          useRecoveryDraft(id, true, reader)
        },
        { initialProps: first }
      )
      await act(async () => store.setSessionDirty(id, true))
      expect(first).toHaveBeenCalledTimes(1)
      rerender(latest)
      expect(latest).not.toHaveBeenCalled()
      await act(async () => jest.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS))
      expect(autosave.mock.calls.at(-1)?.[0].documentRecovery.sessions[0].draft.payload).toBe(
        'Second'.repeat(40000)
      )
      const captured = autosave.mock.calls.at(-1)?.[0].documentRecovery
      for (const liveId of ['verse', 'chorus', '']) {
        await act(async () => useServiceFlowStore.getState().setLiveId(liveId))
        expect(autosave.mock.calls.at(-1)?.[0].documentRecovery).toBe(captured)
      }
      expect(readDraft(id)?.title).toBe('Second')
      expect(latest).toHaveBeenCalledTimes(1)
      await act(async () => store.removeSession(id))
      expect(readDraft(id)).toBeUndefined()
      expect(autosave.mock.calls.at(-1)?.[0].documentRecovery).toBeUndefined()
      unmount()
    } finally {
      store.resetDocumentWorkspace()
      jest.useRealTimers()
    }
  })

  it('binds synchronous plan loads to the selected file before React renders', async () => {
    const selected = { current: { id: 'A', path: '/A.json', name: 'A', lastModified: 1 } }
    const { unmount } = renderHook(() =>
      useAutosaveSession({ activeProjectRef: selected, onStatus: jest.fn() })
    )
    for (const id of ['A', 'B']) {
      await act(async () => {
        selected.current = { id, path: '/' + id + '.json', name: id, lastModified: 1 }
        useServiceFlowStore
          .getState()
          .loadDraft({ items: [{ id, type: 'song', title: id }], slidesByItemId: {}, activeId: id })
      })
    }
    expect(autosave.mock.calls.map(([s]) => [s.project.id, s.items[0].id])).toEqual([
      ['A', 'A'],
      ['B', 'B']
    ])
    unmount()
  })
})
