import { ipcMain, dialog, screen } from 'electron'
import { IpcResponse, DisplayInfo, AppSettings, ProjectMetadata } from '../shared/types'
import { loadAppConfig } from './config'

export function registerIpcHandlers(): void {
  // Config handler (existing)
  ipcMain.handle('get-config', async () => {
    return loadAppConfig()
  })

  // --- Filesystem ---
  ipcMain.handle('fs:selectDirectory', async (): Promise<IpcResponse<string>> => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory']
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      return { success: true, data: result.filePaths[0] }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      return { success: false, error: { message: error.message } }
    }
  })

  // --- Displays ---
  ipcMain.handle('display:getScreens', async (): Promise<IpcResponse<DisplayInfo[]>> => {
    try {
      const displays = screen.getAllDisplays().map((d) => ({
        id: d.id,
        label: d.label || `Display ${d.id}`,
        bounds: d.bounds,
        isPrimary: d.id === screen.getPrimaryDisplay().id
      }))
      return { success: true, data: displays }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      return { success: false, error: { message: error.message } }
    }
  })

  // --- Settings (Stub) ---
  ipcMain.handle('settings:get', async (): Promise<IpcResponse<AppSettings>> => {
    return {
      success: true,
      data: {
        theme: 'system',
        language: 'en',
        autoUpdate: true
      }
    }
  })

  // --- Database (Skeleton) ---
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ipcMain.handle('db:query', async (_event, sql: string): Promise<IpcResponse<any[]>> => {
    console.log(`Executing query: ${sql}`)
    return { success: true, data: [] }
  })

  // --- Project (Skeleton) ---
  ipcMain.handle(
    'project:open',
    async (_event, path: string): Promise<IpcResponse<ProjectMetadata>> => {
      return {
        success: true,
        data: {
          id: 'stub-id',
          name: 'Stub Project',
          path,
          lastModified: Date.now()
        }
      }
    }
  )
}
