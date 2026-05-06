import { ipcMain } from 'electron'
import { registerIpcHandlers } from '../../src/main/ipcHandlers'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  dialog: {
    showOpenDialog: jest.fn()
  },
  screen: {
    getAllDisplays: jest.fn(),
    getPrimaryDisplay: jest.fn()
  },
  app: {
    getPath: jest.fn(),
    isPackaged: false
  }
}))

describe('IPC Handlers Registration', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should register all expected handlers', () => {
    registerIpcHandlers()

    const expectedHandlers = [
      'get-config',
      'fs:selectDirectory',
      'display:getScreens',
      'settings:get',
      'db:query',
      'project:open'
    ]

    const registered = (ipcMain.handle as jest.Mock).mock.calls.map((call) => call[0])
    expectedHandlers.forEach((handler) => {
      expect(registered).toContain(handler)
    })
  })
})
