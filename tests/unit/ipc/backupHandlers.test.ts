const handlers = new Map<
  string,
  (event: { sender: { id: number } }) => Promise<{ success: boolean; error?: { message: string } }>
>()
const operator = { webContents: { id: 5 }, isDestroyed: () => false, reload: jest.fn() }
const output = { reload: jest.fn() }
const open = jest.fn()
const confirmRestore = jest.fn()
const outputWindows = jest.fn()
const restore = jest.fn()
jest.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: never) => handlers.set(channel, fn) },
  app: { getPath: () => '/disposable-profile' },
  dialog: {
    showOpenDialog: (...args: unknown[]) => open(...args),
    showMessageBox: (...args: unknown[]) => confirmRestore(...args)
  },
  BrowserWindow: { getFocusedWindow: () => output }
}))
jest.mock('../../../src/main/windowManager', () => ({
  getMainWindow: () => operator,
  getOpenOutputWindows: () => outputWindows()
}))
jest.mock('../../../src/main/updateManager', () => ({}))
jest.mock('../../../src/main/store', () => ({
  getAppSettings: jest.fn(),
  restoreAppSettings: jest.fn()
}))
jest.mock('../../../src/main/ipc/handlers/audio', () => ({
  syncAudioCaptureEnabledFromSettings: jest.fn()
}))
jest.mock('../../../src/db', () => ({ databaseMigrationsFolder: () => '/test-migrations' }))
jest.mock('../../../src/db/backup', () => ({
  restoreSnapshot: (...args: unknown[]) => restore(...args)
}))
jest.mock('../../../src/main/serviceArchive/liveWorkload', () => ({
  getArchiveLiveWorkloadSnapshot: () => ({ serviceRunActive: false })
}))
jest.mock('../../../src/main/recording/recordingService', () => ({
  getRecordingStatus: () => ({ active: false })
}))
jest.mock('../../../src/main/serviceArchive/archiveMaintenanceHost', () => ({
  setArchiveMaintenanceBackupBusy: jest.fn(),
  listArchiveMaintenanceStatuses: () => []
}))
jest.mock('../../../src/main/stageRuntime/stageRuntimeService', () => ({
  isOperatorWebContents: (sender: { id: number }) => sender.id === operator.webContents.id
}))
import { registerAppHandlers } from '../../../src/main/ipc/handlers/app'
import type { RestoreContext } from '../../../src/db/backup'
beforeEach(() => {
  jest.clearAllMocks()
  registerAppHandlers()
  outputWindows.mockReturnValue({ audience: false, stage: false, stream: false })
  open.mockResolvedValue({ canceled: false, filePaths: ['/selected/fixture.versai'] })
  confirmRestore.mockResolvedValue({ response: 1 })
  restore.mockImplementation((file: string, context: RestoreContext) =>
    context.confirm({ file, exportedAt: 1000, songs: 4 })
  )
})
function run(id = 5): Promise<{ success: boolean; error?: { message: string } }> {
  return handlers.get('app:importBackup')!({ sender: { id } })
}
it('reloads only the operator window even if another window takes focus', async () => {
  expect((await run()).success).toBe(true)
  expect(confirmRestore).toHaveBeenCalledWith(
    operator,
    expect.objectContaining({
      detail: expect.stringContaining('/selected/fixture.versai'),
      defaultId: 0,
      cancelId: 0
    })
  )
  expect(operator.reload).toHaveBeenCalledTimes(1)
  expect(output.reload).not.toHaveBeenCalled()
})
it('does not open a picker for outputs or when presenting', async () => {
  expect((await run(7)).success).toBe(false)
  outputWindows.mockReturnValue({ stage: true })
  expect((await run()).success).toBe(false)
  expect(open).not.toHaveBeenCalled()
})
it('rechecks outputs after confirmation and leaves the workspace intact on cancellation', async () => {
  confirmRestore.mockResolvedValueOnce({ response: 0 })
  expect(await run()).toMatchObject({ success: false, error: { message: 'Canceled' } })
  confirmRestore.mockImplementationOnce(async () => {
    outputWindows.mockReturnValue({ stream: true })
    return { response: 1 }
  })
  expect((await run()).success).toBe(false)
  expect(operator.reload).not.toHaveBeenCalled()
})
