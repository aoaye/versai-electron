import { ipcMain, screen, BrowserWindow } from 'electron'
import type { DisplayInfo } from '../../../shared/types'
import { wrapHandler } from '../wrapHandler'

export function registerDisplayHandlers(): void {
  ipcMain.handle(
    'display:getScreens',
    wrapHandler(async (): Promise<DisplayInfo[]> => {
      return screen.getAllDisplays().map((d) => ({
        id: d.id,
        label: d.label || `Display ${d.id}`,
        bounds: d.bounds,
        isPrimary: d.id === screen.getPrimaryDisplay().id
      }))
    })
  )

  ipcMain.handle(
    'display:getPrimaryScreen',
    wrapHandler(async (): Promise<DisplayInfo> => {
      const display = screen.getPrimaryDisplay()
      return {
        id: display.id,
        label: display.label || `Display ${display.id}`,
        bounds: display.bounds,
        isPrimary: true
      }
    })
  )

  const emitDisplaysChanged = (): void => {
    const displays = screen.getAllDisplays().map((d) => ({
      id: d.id,
      label: d.label || `Display ${d.id}`,
      bounds: d.bounds,
      isPrimary: d.id === screen.getPrimaryDisplay().id
    }))
    BrowserWindow.getAllWindows().forEach((win) => {
      if (!win.isDestroyed()) {
        win.webContents.send('display:changed', displays)
      }
    })
  }

  screen.on('display-added', emitDisplaysChanged)
  screen.on('display-removed', emitDisplaysChanged)
  screen.on('display-metrics-changed', emitDisplaysChanged)
}
