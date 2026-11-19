import { ipcMain } from 'electron'
import { getMainWindow, getOpenOutputWindows } from '../../windowManager'
import { wrapHandler } from '../wrapHandler'

export function registerWindowHandlers(): void {
  ipcMain.handle(
    'window:minimize',
    wrapHandler(async () => {
      const win = getMainWindow()
      if (win) win.minimize()
    })
  )

  ipcMain.handle(
    'window:maximize',
    wrapHandler(async () => {
      const win = getMainWindow()
      if (win) {
        if (win.isMaximized()) {
          win.unmaximize()
        } else {
          win.maximize()
        }
      }
    })
  )

  ipcMain.handle(
    'window:close',
    wrapHandler(async () => {
      const win = getMainWindow()
      if (win) win.close()
    })
  )

  ipcMain.handle(
    'window:isMaximized',
    wrapHandler(async () => {
      const win = getMainWindow()
      return win ? win.isMaximized() : false
    })
  )

  ipcMain.handle(
    'window:getOpenOutputWindows',
    wrapHandler(async () => getOpenOutputWindows())
  )
}
