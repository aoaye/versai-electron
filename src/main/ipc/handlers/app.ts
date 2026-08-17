import { ipcMain, dialog, BrowserWindow, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import type { UpdateStatus } from '../../../shared/types'
import { checkForUpdates, downloadUpdate, installUpdate } from '../../updateManager'
import { getAppSettings, restoreAppSettings } from '../../store'
import { closeDatabase, initDatabase } from '../../../db'
import { wrapHandler } from '../wrapHandler'

export function registerAppHandlers(): void {
  ipcMain.handle(
    'app:checkForUpdates',
    wrapHandler(async (): Promise<UpdateStatus> => checkForUpdates())
  )

  ipcMain.handle(
    'app:downloadUpdate',
    wrapHandler(async () => {
      await downloadUpdate()
    })
  )

  ipcMain.handle(
    'app:installUpdate',
    wrapHandler(async () => {
      await installUpdate()
    })
  )

  ipcMain.handle(
    'app:exportBackup',
    wrapHandler(async () => {
      const result = await dialog.showSaveDialog({
        title: 'Export VersAI Backup',
        defaultPath: 'versai-backup.versai',
        filters: [{ name: 'VersAI Backup', extensions: ['versai'] }]
      })

      if (result.canceled || !result.filePath) {
        return { success: false, error: { message: 'Canceled' } }
      }

      const dbPath = path.join(app.getPath('userData'), 'database.db')
      let dbBuffer: Buffer
      try {
        dbBuffer = await fs.readFile(dbPath)
      } catch {
        dbBuffer = Buffer.alloc(0)
      }

      const backupPayload = {
        version: 1,
        exportedAt: Date.now(),
        database: dbBuffer.toString('base64'),
        settings: getAppSettings()
      }

      await fs.writeFile(result.filePath, JSON.stringify(backupPayload, null, 2), 'utf-8')
      return undefined
    })
  )

  ipcMain.handle(
    'app:importBackup',
    wrapHandler(async () => {
      try {
        const result = await dialog.showOpenDialog({
          title: 'Import VersAI Backup',
          filters: [{ name: 'VersAI Backup', extensions: ['versai'] }],
          properties: ['openFile']
        })

        if (result.canceled || result.filePaths.length === 0) {
          return { success: false, error: { message: 'Canceled' } }
        }

        const backupPath = result.filePaths[0]
        const fileContent = await fs.readFile(backupPath, 'utf-8')
        const backupPayload = JSON.parse(fileContent)

        if (
          !backupPayload.version ||
          backupPayload.database === undefined ||
          !backupPayload.settings
        ) {
          return { success: false, error: { message: 'Invalid backup file format' } }
        }

        closeDatabase()

        const dbPath = path.join(app.getPath('userData'), 'database.db')
        const dbBuffer = Buffer.from(backupPayload.database, 'base64')
        await fs.writeFile(dbPath, dbBuffer)

        restoreAppSettings(backupPayload.settings)
        initDatabase()

        const focusedWindow = BrowserWindow.getFocusedWindow()
        if (focusedWindow) {
          focusedWindow.reload()
        } else {
          app.relaunch()
          app.exit(0)
        }
        return undefined
      } catch (error: unknown) {
        try {
          initDatabase()
        } catch {
          // Fallback: ignore re-initialization error if already active
        }
        throw error
      }
    })
  )
}
