/**
 * Regression cover for the pop-out IPC handler argument contract (VRS-327).
 *
 * `wrapHandler` forwards only the invoke arguments and never the
 * IpcMainInvokeEvent. A handler declared as `(_event, payload)` therefore
 * received the payload in the event slot and `undefined` as its payload, which
 * silently disabled pop-out theme sync and bounds restore.
 */
import { ipcMain } from 'electron'
import { registerWorkspacePopoutHandlers } from '../../src/main/ipc/handlers/workspacePopouts'

jest.mock('electron', () => ({
  ipcMain: { handle: jest.fn() }
}))

jest.mock('../../src/main/workspacePopoutWindows', () => ({
  broadcastWorkspacePopoutTheme: jest.fn(),
  closeAllWorkspacePopouts: jest.fn(),
  listWorkspacePopoutRecords: jest.fn(() => []),
  relocateWorkspacePopoutsForDisplayChange: jest.fn(),
  resolveWorkspacePopoutUrlForRenderer: jest.fn(() => 'http://127.0.0.1/popout.html'),
  setPendingWorkspacePopoutBounds: jest.fn()
}))

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>

function registeredHandlers(): Map<string, Handler> {
  const handle = ipcMain.handle as jest.Mock
  const map = new Map<string, Handler>()
  for (const [channel, handler] of handle.mock.calls) {
    map.set(channel as string, handler as Handler)
  }
  return map
}

describe('workspace pop-out IPC handlers receive their payloads (VRS-327)', () => {
  let handlers: Map<string, Handler>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let popouts: any

  beforeEach(() => {
    jest.clearAllMocks()
    popouts = jest.requireMock('../../src/main/workspacePopoutWindows')
    registerWorkspacePopoutHandlers()
    handlers = registeredHandlers()
  })

  it('forwards the theme to the pop-out broadcast', async () => {
    await handlers.get('workspacePopout:broadcastTheme')?.({}, 'dark')
    expect(popouts.broadcastWorkspacePopoutTheme).toHaveBeenCalledWith('dark')
  })

  it('forwards every supported theme value', async () => {
    for (const theme of ['dark', 'light', 'system'] as const) {
      await handlers.get('workspacePopout:broadcastTheme')?.({}, theme)
      expect(popouts.broadcastWorkspacePopoutTheme).toHaveBeenLastCalledWith(theme)
    }
  })

  it('forwards pending bounds entries', async () => {
    const entries = [
      { groupId: '1', displayId: 0, position: { x: 0, y: 0, width: 10, height: 10 } }
    ]
    await handlers.get('workspacePopout:setPendingBounds')?.({}, entries)
    expect(popouts.setPendingWorkspacePopoutBounds).toHaveBeenCalledWith(entries)
  })

  it('ignores a non-array bounds payload instead of throwing', async () => {
    const result = await handlers.get('workspacePopout:setPendingBounds')?.({}, 'nonsense')
    expect(result).toEqual({ success: true })
    expect(popouts.setPendingWorkspacePopoutBounds).not.toHaveBeenCalled()
  })

  it('drops bounds entries with a missing group id', async () => {
    await handlers.get('workspacePopout:setPendingBounds')?.({}, [{ displayId: 0 }])
    expect(popouts.setPendingWorkspacePopoutBounds).not.toHaveBeenCalled()
  })

  it('strips non-finite positions rather than passing them to window placement', async () => {
    await handlers.get('workspacePopout:setPendingBounds')?.({}, [
      { groupId: '1', position: { x: Number.NaN, y: 0, width: 10, height: 10 } }
    ])
    expect(popouts.setPendingWorkspacePopoutBounds).toHaveBeenCalledWith([{ groupId: '1' }])
  })

  it('ignores an unrecognised theme value', async () => {
    const result = await handlers.get('workspacePopout:broadcastTheme')?.({}, 'neon')
    expect(result).toEqual({ success: true })
    expect(popouts.broadcastWorkspacePopoutTheme).not.toHaveBeenCalled()
  })

  it('honours an explicit redock:false on closeAll', async () => {
    await handlers.get('workspacePopout:closeAll')?.({}, { redock: false })
    expect(popouts.closeAllWorkspacePopouts).toHaveBeenCalledWith({ redock: false })
  })

  it('defaults closeAll to redocking when no options are given', async () => {
    await handlers.get('workspacePopout:closeAll')?.({})
    expect(popouts.closeAllWorkspacePopouts).toHaveBeenCalledWith({ redock: true })
  })
})
