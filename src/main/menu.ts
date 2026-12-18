import { app, Menu, MenuItemConstructorOptions, dialog } from 'electron'
import { getMainWindowRef } from './mainWindowRef'
import { checkForUpdates, downloadUpdate, installUpdate } from './updateManager'

function sendOperatorAction(action: string): void {
  const operator = getMainWindowRef()
  if (!operator || operator.isDestroyed()) return
  if (operator.isMinimized()) operator.restore()
  operator.focus()
  operator.webContents.send('menu-action', action)
}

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
          label: 'New Plan',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendOperatorAction('new-project')
        },
        {
          label: 'Open Plan',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendOperatorAction('open-project')
        },
        {
          label: 'Save Plan',
          accelerator: 'CmdOrCtrl+S',
          click: () => sendOperatorAction('save-project')
        },
        { type: 'separator' },
        {
          label: 'Settings',
          accelerator: 'CmdOrCtrl+,',
          click: () => sendOperatorAction('open-settings')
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
            const result = await checkForUpdates().catch(async () => {
              await dialog.showMessageBox({
                type: 'error',
                title: 'Updates',
                message: 'Could not check for updates. Check your connection and try again.'
              })
              return null
            })
            if (!result) return
            if (!result.status || result.status === 'not-available') {
              await dialog.showMessageBox({
                type: 'info',
                title: 'Updates',
                message: result.releaseNotes ?? 'VersAI is up to date.'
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
          label: 'VersAI Help',
          click: () => sendOperatorAction('open-help')
        }
      ]
    }
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}
