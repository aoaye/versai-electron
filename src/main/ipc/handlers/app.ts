import { ipcMain, dialog, BrowserWindow, app, shell } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import type { UpdateStatus } from '../../../shared/types'
import { checkForUpdates, downloadUpdate, installUpdate } from '../../updateManager'
import { getAppSettings, restoreAppSettings } from '../../store'
import { syncAudioCaptureEnabledFromSettings } from './audio'
import { closeDatabase, initDatabase } from '../../../db'
import { wrapHandler } from '../wrapHandler'
import { validateSafeExternalUrl } from '../../../shared/entitlements'
import { isOperatorWebContents } from '../../stageRuntime/stageRuntimeService'
import {
  cancelArchiveMaintenance,
  listArchiveMaintenanceStatuses,
  setArchiveMaintenanceBackupBusy
} from '../../serviceArchive/archiveMaintenanceHost'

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

  ipcMain.handle('shell:openExternal', async (event, raw: unknown) => {
    if (!isOperatorWebContents(event.sender)) {
      return { success: false, error: { message: 'Unauthorized', code: 'unauthorized' } }
    }
    const validated = validateSafeExternalUrl(raw)
    if (!validated.ok) {
      return {
        success: false,
        error: { message: `External link blocked (${validated.reason})`, code: validated.reason }
      }
    }
    try {
      await shell.openExternal(validated.href)
      return { success: true, data: { href: validated.href } }
    } catch (err) {
      return {
        success: false,
        error: {
          message: err instanceof Error ? err.message : 'Failed to open external URL',
          code: 'open_failed'
        }
      }
    }
  })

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
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return {
          success: false,
          error: { message: `Failed to read database for backup: ${message}` }
        }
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

        // Coordinate with archive maintenance (VRS-273): cancel in-flight ops
        // and refuse new ones while the DB is closed for import.
        setArchiveMaintenanceBackupBusy(true)
        for (const record of listArchiveMaintenanceStatuses()) {
          if (
            record.status === 'running' ||
            record.status === 'pending' ||
            record.status === 'paused'
          ) {
            cancelArchiveMaintenance(record.requestId)
          }
        }

        closeDatabase()

        const dbPath = path.join(app.getPath('userData'), 'database.db')
        const dbBuffer = Buffer.from(backupPayload.database, 'base64')
        const sqliteHeader = 'SQLite format 3\0'
        if (
          dbBuffer.length < sqliteHeader.length ||
          dbBuffer.subarray(0, sqliteHeader.length).toString('utf8') !== sqliteHeader
        ) {
          initDatabase()
          setArchiveMaintenanceBackupBusy(false)
          return {
            success: false,
            error: { message: 'Backup database is empty or not a valid SQLite file' }
          }
        }

        const tempDbPath = `${dbPath}.import-tmp`
        await fs.writeFile(tempDbPath, dbBuffer)
        await fs.rename(tempDbPath, dbPath)

        restoreAppSettings(backupPayload.settings)
        syncAudioCaptureEnabledFromSettings()
        initDatabase()
        setArchiveMaintenanceBackupBusy(false)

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
        setArchiveMaintenanceBackupBusy(false)
        throw error
      }
    })
  )
}
