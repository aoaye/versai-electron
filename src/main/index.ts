import { app, BrowserWindow, ipcMain, protocol, net } from 'electron'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import { createMainWindow, createSplashWindow } from './windowManager'
import { registerIpcHandlers } from './ipcHandlers'
import { setupAppMenu } from './menu'
import { initAutoUpdater } from './updateManager'
import { initDatabase } from '../db'

// Register local-file scheme as privileged
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-file',
    privileges: {
      standard: true,
      bypassCSP: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

function createWindow(): void {
  const splash = createSplashWindow()
  const main = createMainWindow()

  ipcMain.on('renderer-ready', () => {
    if (splash && !splash.isDestroyed()) {
      splash.close()
    }
    if (main && !main.isDestroyed()) {
      main.show()
    }
  })
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Initialize SQLite database and run migrations
  initDatabase()

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Register local-file protocol handler
  protocol.handle('local-file', (request) => {
    try {
      const fileUrl = request.url
        .replace(/^local-file:\/\/\//, 'file:///')
        .replace(/^local-file:\/\//, 'file://')
      return net.fetch(fileUrl)
    } catch (err) {
      console.error('local-file protocol failed:', err)
      return new Response('Internal Error', { status: 500 })
    }
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))
  initAutoUpdater()
  registerIpcHandlers()
  setupAppMenu()
  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
