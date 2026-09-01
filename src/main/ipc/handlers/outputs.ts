import { ipcMain } from 'electron'
import {
  createAudienceWindow,
  getAudienceWindow,
  createStageRouteWindow,
  closeStageRouteWindow,
  syncStageRoutePayload,
  createStageWindow,
  getStageWindow,
  createStreamWindow,
  getStreamWindow
} from '../../windowManager'
import { PRIMARY_STAGE_ROUTE_ID } from '../../../shared/stageRoutes'

export function registerOutputHandlers(): void {
  ipcMain.on('audience:sync-payload', (_event, payload) => {
    const audienceWindow = getAudienceWindow()
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.webContents.send('audience:sync-payload', payload)
    }
  })

  ipcMain.handle(
    'audience:open',
    async (_event, displayId?: number, options?: { fullscreen?: boolean }) => {
      createAudienceWindow(displayId, options)
    }
  )

  ipcMain.handle('audience:close', async () => {
    const audienceWindow = getAudienceWindow()
    if (audienceWindow && !audienceWindow.isDestroyed()) {
      audienceWindow.close()
    }
  })

  /** Legacy single-route sync — primary route only. */
  ipcMain.on('stage:sync-payload', (_event, payload) => {
    syncStageRoutePayload(PRIMARY_STAGE_ROUTE_ID, payload)
  })

  ipcMain.on('stage:sync-route-payload', (_event, routeId: string, payload) => {
    if (typeof routeId !== 'string' || !routeId) return
    syncStageRoutePayload(routeId, payload)
  })

  ipcMain.handle('stage:open', async (_event, displayId?: number) => {
    createStageWindow(displayId)
  })

  ipcMain.handle('stage:openRoute', async (_event, routeId: string, displayId?: number) => {
    if (typeof routeId !== 'string' || !routeId) return
    createStageRouteWindow(routeId, displayId)
  })

  ipcMain.handle('stage:close', async () => {
    const stageWindow = getStageWindow()
    if (stageWindow && !stageWindow.isDestroyed()) {
      stageWindow.close()
    }
  })

  ipcMain.handle('stage:closeRoute', async (_event, routeId: string) => {
    if (typeof routeId !== 'string' || !routeId) return
    closeStageRouteWindow(routeId)
  })

  ipcMain.on('stream:sync-payload', (_event, payload) => {
    const streamWindow = getStreamWindow()
    if (streamWindow && !streamWindow.isDestroyed()) {
      streamWindow.webContents.send('stream:sync-payload', payload)
    }
  })

  ipcMain.handle(
    'stream:open',
    async (_event, displayId?: number, options?: { transparent?: boolean }) => {
      createStreamWindow(displayId, options)
    }
  )

  ipcMain.handle('stream:close', async () => {
    const streamWindow = getStreamWindow()
    if (streamWindow && !streamWindow.isDestroyed()) {
      streamWindow.close()
    }
  })
}
