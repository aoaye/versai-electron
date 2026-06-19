import { app, Menu, MenuItemConstructorOptions, shell, BrowserWindow, dialog } from 'electron'
import { checkForUpdates, downloadUpdate, installUpdate } from './updateManager'

export function setupAppMenu(): void {
  const isMac = process.platform === 'darwin'

  const template: MenuItemConstructorOptions[] = [
    // { role: 'appMenu' }
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' }
            ] as MenuItemConstructorOptions[]
          }
        ]
      : []),
    // { role: 'fileMenu' }
    {
      label: 'File',
      submenu: [
        {
          label: 'New Project',
          accelerator: 'CmdOrCtrl+N',
          click: (_item, focusedWindow) => {
            if (focusedWindow && 'webContents' in focusedWindow) {
              ;(focusedWindow as BrowserWindow).webContents.send('menu-action', 'new-project')
            }
          }
        },
        {
          label: 'Open Project',
          accelerator: 'CmdOrCtrl+O',
          click: (_item, focusedWindow) => {
            if (focusedWindow && 'webContents' in focusedWindow) {
              ;(focusedWindow as BrowserWindow).webContents.send('menu-action', 'open-project')
            }
          }
        },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: (_item, focusedWindow) => {
            if (focusedWindow && 'webContents' in focusedWindow) {
              ;(focusedWindow as BrowserWindow).webContents.send('menu-action', 'save-project')
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: (_item, focusedWindow) => {
            if (focusedWindow && 'webContents' in focusedWindow) {
              ;(focusedWindow as BrowserWindow).webContents.send('menu-action', 'open-settings')
            }
          }
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    // { role: 'editMenu' }
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        ...(isMac
          ? [
              { role: 'pasteAndMatchStyle' },
              { role: 'delete' },
              { role: 'selectAll' },
              { type: 'separator' },
              {
                label: 'Speech',
                submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }]
              }
            ]
          : [{ role: 'delete' }, { type: 'separator' }, { role: 'selectAll' }])
      ] as MenuItemConstructorOptions[]
    },
    // { role: 'viewMenu' }
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    // { role: 'windowMenu' }
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [{ type: 'separator' }, { role: 'front' }, { type: 'separator' }, { role: 'window' }]
          : [{ role: 'close' }])
      ] as MenuItemConstructorOptions[]
    },
    {
      role: 'help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: async () => {
            const result = await checkForUpdates()
            if (!result.status || result.status === 'not-available') {
              await dialog.showMessageBox({
                type: 'info',
                title: 'Updates',
                message:
                  result.releaseNotes ??
                  'No update is available right now. Auto updates are available only in packaged builds.'
              })
              return
            }

            const download = await dialog.showMessageBox({
              type: 'question',
              buttons: ['Download', 'Later'],
              defaultId: 0,
              cancelId: 1,
              title: 'Update Available',
              message: `Version ${result.version} is available. Would you like to download it now?`,
              detail: result.releaseNotes ?? 'A new version is ready to download.'
            })

            if (download.response === 0) {
              try {
                await downloadUpdate()
                const install = await dialog.showMessageBox({
                  type: 'question',
                  buttons: ['Install and Restart', 'Later'],
                  defaultId: 0,
                  cancelId: 1,
                  title: 'Install Update',
                  message: 'The update has been downloaded.',
                  detail: 'Restart the app now to install the update.'
                })

                if (install.response === 0) {
                  await installUpdate()
                }
              } catch (error: unknown) {
                await dialog.showMessageBox({
                  type: 'error',
                  title: 'Update Error',
                  message:
                    error instanceof Error
                      ? error.message
                      : 'An error occurred while downloading the update.'
                })
              }
            }
          }
        },
        {
          label: 'Learn More',
          click: async () => {
            await shell.openExternal('https://electronjs.org')
          }
        }
      ]
    }
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}
