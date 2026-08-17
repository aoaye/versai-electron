import { ipcMain } from 'electron'
import { loadAppConfig } from '../../config'

export function registerConfigHandlers(): void {
  ipcMain.handle('get-config', async () => loadAppConfig())
}
