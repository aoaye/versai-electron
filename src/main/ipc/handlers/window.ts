import { ipcMain } from 'electron'
import { getMainWindow } from '../../windowManager'

export function registerWindowHandlers(): void {
  ipcMain.handle('window:minimize', async () => {
    const win = getMainWindow()
    if (win) win.minimize()
  })

  ipcMain.handle('window:maximize', async () => {
    const win = getMainWindow()
    if (win) {
      if (win.isMaximized()) {
        win.unmaximize()
      } else {
        win.maximize()
      }
    }
  })

  ipcMain.handle('window:close', async () => {
    const win = getMainWindow()
    if (win) win.close()
  })

  ipcMain.handle('window:isMaximized', async () => {
    const win = getMainWindow()
    return win ? win.isMaximized() : false
  })
}
