import { ipcMain } from 'electron'
import { registerWorkspacePopoutHandlers } from '../../src/main/ipc/handlers/workspacePopouts'
import {
  broadcastWorkspacePopoutTheme,
  closeAllWorkspacePopouts,
  setPendingWorkspacePopoutBounds
} from '../../src/main/workspacePopoutWindows'
import { DEFAULT_APPEARANCE } from '../../src/shared/operatorAppearance'

jest.mock('electron', () => ({ ipcMain: { handle: jest.fn() } }))
jest.mock('../../src/main/workspacePopoutWindows', () => ({
  broadcastWorkspacePopoutTheme: jest.fn(),
  closeAllWorkspacePopouts: jest.fn(),
  setPendingWorkspacePopoutBounds: jest.fn()
}))
it('forwards theme, position and redock preferences through the IPC wrapper', async () => {
  registerWorkspacePopoutHandlers()
  const handlers = new Map(
    (ipcMain.handle as jest.Mock).mock.calls.map(([id, handler]) => [id, handler])
  )
  const theme = { mode: 'dark', appearance: DEFAULT_APPEARANCE }
  await handlers.get('workspacePopout:broadcastTheme')({}, theme)
  expect(broadcastWorkspacePopoutTheme).toHaveBeenCalledWith(theme)
  await handlers.get('workspacePopout:setPendingBounds')({}, [])
  expect(setPendingWorkspacePopoutBounds).toHaveBeenCalledWith([])
  await handlers.get('workspacePopout:closeAll')({}, { redock: false })
  expect(closeAllWorkspacePopouts).toHaveBeenCalledWith({ redock: false })
})
