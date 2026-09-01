import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { CapabilityDeniedError, toIpcCapabilityError } from '../../../shared/capabilities/enforce'
import { NDI_INTEGRATION_CAPABILITY } from '../../../shared/ndi'
import {
  isCapabilityAllowedForLiveSession,
  requireCapabilityForLiveSession
} from '../../entitlements/capabilityGate'
import { getNdiOutputService } from '../../ndi/ndiOutputService'
import { isOperatorWebContents } from '../../stageRuntime/stageRuntimeService'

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
  service.setCapability(isCapabilityAllowedForLiveSession(NDI_INTEGRATION_CAPABILITY))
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
    try {
      requireCapabilityForLiveSession(NDI_INTEGRATION_CAPABILITY)
    } catch (err) {
      if (err instanceof CapabilityDeniedError) {
        return { success: false, error: toIpcCapabilityError(err.explanation) }
      }
      throw err
    }
    return { success: true, data: await service.start() }
  })

  ipcMain.handle('ndi:stop', async (event: IpcMainInvokeEvent) => {
    if (!isOperatorWebContents(event.sender)) return unauthorized()
    return { success: true, data: await service.stop('stopped by operator') }
  })
}
