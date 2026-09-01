import { ipcMain } from 'electron'
import { registerIpcHandlers } from '../../src/main/ipc/registerIpcHandlers'

jest.mock('electron', () => ({
  ipcMain: {
    handle: jest.fn(),
    on: jest.fn()
  },
  BrowserWindow: {
    getAllWindows: () => []
  },
  dialog: {
    showOpenDialog: jest.fn()
  },
  screen: {
    getAllDisplays: jest.fn(),
    getPrimaryDisplay: jest.fn(),
    on: jest.fn()
  },
  app: {
    getPath: jest.fn(),
    isPackaged: false
  }
}))

jest.mock('../../src/main/store', () => ({
  getAppSettings: () => ({
    audioVadEnabled: true,
    audioVadSensitivity: 0.35
  }),
  updateAppSettings: jest.fn()
}))

jest.mock('../../src/main/windowManager', () => ({
  getMainWindow: () => ({
    isDestroyed: () => false,
    webContents: { id: 1 }
  })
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
      'display:getPrimaryScreen',
      'settings:get',
      'settings:update',
      'app:checkForUpdates',
      'app:downloadUpdate',
      'app:installUpdate',
      'project:open',
      'project:autosave',
      'project:autosave:probe',
      'project:autosave:discard',
      'audio:get-stats',
      'audio:get-vad-snapshot',
      'audio:reset-vad-session',
      'audio:set-consumer-paused',
      'transcription:start',
      'transcription:stop',
      'transcription:get-status',
      'transcription:get-stabilized',
      'transcription:update-context',
      'transcription:get-context',
      'serviceEvents:startRun',
      'serviceEvents:endRun',
      'serviceEvents:discardRun',
      'serviceEvents:append',
      'serviceEvents:appendBatch',
      'serviceEvents:getOpenRun',
      'serviceEvents:list',
      'serviceClock:getSnapshot',
      'serviceClock:listMappings',
      'serviceClock:appendMapping',
      'serviceClock:closeMapping',
      'recording:start',
      'recording:stop',
      'recording:status',
      'recording:list',
      'recording:wipe',
      'recording:prune',
      'recording:addMappingSegment',
      'recording:recordDiscontinuity',
      'ndi:getStatus',
      'ndi:applySettings',
      'ndi:start',
      'ndi:stop'
    ]

    const registered = (ipcMain.handle as jest.Mock).mock.calls.map((call) => call[0])
    expectedHandlers.forEach((handler) => {
      expect(registered).toContain(handler)
    })
  })
})
