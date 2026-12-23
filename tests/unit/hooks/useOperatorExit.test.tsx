import { act, renderHook } from '@testing-library/react'
import { useOperatorExit } from '../../../src/renderer/src/hooks/useOperatorExit'

jest.mock('../../../src/renderer/src/documents/registry', () => ({
  getDocumentAdapter: () => ({ save: mockSave })
}))
jest.mock('../../../src/renderer/src/stores/documentWorkspaceStore', () => ({
  useDocumentWorkspaceStore: Object.assign(
    (selector: (value: unknown) => unknown) => selector({ sessions: mockSessions }),
    { getState: () => ({ sessions: mockSessions }) }
  )
}))
const mockSessions: Record<string, { id: string; title: string; isDirty: boolean; kind: string }> =
  {}
const mockSave = jest.fn()
let request: (id: number) => void
const resolveExit = jest.fn()
beforeEach(() => {
  jest.clearAllMocks()
  for (const key of Object.keys(mockSessions)) delete mockSessions[key]
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      window: {
        onExitRequested: (callback: typeof request) => {
          request = callback
          return () => {}
        },
        resolveExit
      }
    }
  })
})
it('protects edits made during an asynchronous save and ignores duplicate actions', async () => {
  let finish!: (ok: boolean) => void
  const savePlan = jest.fn(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve
      })
  )
  const { result } = renderHook(() =>
    useOperatorExit({ planDirty: () => true, savePlan, blocked: () => false })
  )
  act(() => request(5))
  act(() => {
    void result.current.dialog.onSave?.()
  })
  act(() => {
    result.current.dialog.onDiscard?.()
    void result.current.dialog.onSave?.()
  })
  expect(savePlan).toHaveBeenCalledTimes(1)
  await act(async () => finish(true))
  expect(result.current.dialog.isOpen).toBe(true)
  expect(resolveExit).not.toHaveBeenCalled()
  act(() => result.current.dialog.onClose())
  expect(resolveExit).toHaveBeenCalledWith(5, false)
})

it('stays open on editor failure and saves reconciled slides after an editor retry', async () => {
  mockSessions.song = { id: 'song', kind: 'song', title: 'Draft', isDirty: true }
  let dirty = false
  const savePlan = jest.fn(async () => {
    dirty = false
    return true
  })
  const { result } = renderHook(() =>
    useOperatorExit({ planDirty: () => dirty, savePlan, blocked: () => false })
  )
  act(() => request(9))
  mockSave.mockResolvedValueOnce(false)
  await act(async () => {
    await result.current.dialog.onSave?.()
  })
  expect(resolveExit).not.toHaveBeenCalled()
  expect(savePlan).not.toHaveBeenCalled()
  mockSave.mockImplementationOnce(async () => {
    mockSessions.song.isDirty = false
    dirty = true
    return true
  })
  await act(async () => {
    await result.current.dialog.onSave?.()
  })
  expect(savePlan).toHaveBeenCalledTimes(1)
  expect(resolveExit).toHaveBeenCalledWith(9, true)
})

it('rejects close while another decision is pending and permits clean exit', () => {
  let pending = true
  const { result } = renderHook(() =>
    useOperatorExit({ planDirty: () => false, savePlan: jest.fn(), blocked: () => pending })
  )
  act(() => request(11))
  expect(resolveExit).toHaveBeenCalledWith(11, false)
  expect(result.current.canRestart()).toBe(false)
  pending = false
  act(() => request(12))
  expect(resolveExit).toHaveBeenCalledWith(12, true)
})
