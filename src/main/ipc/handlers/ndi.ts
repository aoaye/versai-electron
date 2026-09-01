import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import { getNdiOutputService } from '../../ndi/ndiOutputService'
import { isOperatorWebContents } from '../../stageRuntime/stageRuntimeService'
import { BrowserWindow } from 'electron'

function unauthorized(): { success: false; error: { message: string } } {
  return { success: false, error: { message: 'Unauthorized' } }
}

function broadcastStatus(): void {
  const status = getNdiOutputService().getStatus()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('ndi:changed', status)
    }
  }
}

export function registerNdiHandlers(): void {
  const service = getNdiOutputService()
  service.subscribe(() => broadcastStatus())

  ipcMain.handle('ndi:getStatus', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: service.getStatus() }
  })

  ipcMain.handle('ndi:applySettings', async (event: IpcMainInvokeEvent, settings: unknown) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: service.applySettings(settings) }
  })

  ipcMain.handle('ndi:start', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: await service.start() }
  })

  ipcMain.handle('ndi:stop', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: await service.stop('stopped by operator') }
  })
}
