import { ipcMain, dialog, app, shell, clipboard } from 'electron'
import { z } from 'zod'
import path from 'path'
import type { UpdateStatus } from '../../../shared/types'
import { checkForUpdates, downloadUpdate, installUpdate } from '../../updateManager'
import { getAppSettings, restoreAppSettings } from '../../store'
import { syncAudioCaptureEnabledFromSettings } from './audio'
import { closeDatabase, initDatabase, getSqlite, databaseMigrationsFolder } from '../../../db'
import { exportSnapshot, restoreSnapshot } from '../../../db/backup'
import { getMainWindow, getOpenOutputWindows } from '../../windowManager'
import { getArchiveLiveWorkloadSnapshot } from '../../serviceArchive/liveWorkload'
import { getRecordingStatus } from '../../recording/recordingService'
import { wrapHandler } from '../wrapHandler'
import { validateSafeExternalUrl } from '../../../shared/entitlements'
import { isOperatorWebContents } from '../../stageRuntime/stageRuntimeService'
import {
  cancelArchiveMaintenance,
  listArchiveMaintenanceStatuses,
  setArchiveMaintenanceBackupBusy
} from '../../serviceArchive/archiveMaintenanceHost'

export function registerAppHandlers(): void {
  const writeClipboardSchema = z.tuple([z.string().max(500_000)])
  ipcMain.handle('app:writeClipboardText', async (event, ...raw: unknown[]) => {
    if (!isOperatorWebContents(event.sender)) {
      return { success: false, error: { message: 'Unauthorized', code: 'unauthorized' } }
    }
    return wrapHandler(async (text: string) => {
      clipboard.writeText(text)
      return { ok: true as const }
    }, writeClipboardSchema)(event, ...raw)
  })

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
      if (
        getArchiveLiveWorkloadSnapshot().serviceRunActive ||
        getRecordingStatus().active ||
        Object.values(getOpenOutputWindows()).some(Boolean)
      ) {
        throw new Error(
          'End the service, stop recording and close output windows before restarting.'
        )
      }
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

  registerBackupHandler('app:exportBackup', async () => {
    const result = await dialog.showSaveDialog({
      title: 'Export VersAI Backup',
      defaultPath: 'versai-backup.versai',
      filters: [{ name: 'VersAI Backup', extensions: ['versai'] }]
    })
    if (result.canceled || !result.filePath) return false
    await exportSnapshot(getSqlite(), getAppSettings(), result.filePath)
    return true
  })
  registerBackupHandler('app:importBackup', async () => {
    const operator = getMainWindow()
    if (!operator || operator.isDestroyed())
      throw new Error('Open the operator workspace to restore a backup.')
    function checkRestoreAllowed(): void {
      const workload = getArchiveLiveWorkloadSnapshot()
      if (
        workload.serviceRunActive ||
        getRecordingStatus().active ||
        Object.values(getOpenOutputWindows()).some(Boolean)
      ) {
        throw new Error(
          'End the service, stop recording and close output windows before restoring.'
        )
      }
      if (operator?.isDestroyed() || getMainWindow() !== operator)
        throw new Error('The operator workspace closed.')
    }
    checkRestoreAllowed()
    const result = await dialog.showOpenDialog(operator, {
      title: 'Choose a VersAI backup',
      filters: [{ name: 'VersAI Backup', extensions: ['versai'] }],
      properties: ['openFile']
    })
    if (result.canceled || !result.filePaths.length) return false
    try {
      const restored = await restoreSnapshot(result.filePaths[0], {
        databasePath: path.join(app.getPath('userData'), 'database.db'),
        migrationsFolder: databaseMigrationsFolder(),
        confirm: async ({ file, exportedAt, songs }) => {
          checkRestoreAllowed()
          const answer = await dialog.showMessageBox(operator, {
            type: 'warning',
            message: 'Replace this computer’s VersAI library and settings?',
            detail: [
              file,
              'Backed up ' + new Date(exportedAt).toLocaleString() + ' · ' + songs + ' songs',
              'Restoring replaces the current database, including songs, Bibles and service history. Settings will be replaced and the workspace will reload. Save any open work first. Linked media files are not included.'
            ].join('\n\n'),
            buttons: ['Cancel', 'Restore backup'],
            cancelId: 0,
            defaultId: 0
          })
          if (answer.response !== 1) return false
          checkRestoreAllowed()
          setArchiveMaintenanceBackupBusy(true)
          for (const record of listArchiveMaintenanceStatuses()) {
            if (['running', 'pending', 'paused'].includes(record.status))
              cancelArchiveMaintenance(record.requestId)
          }
          return true
        },
        getSettings: getAppSettings,
        close: closeDatabase,
        open: () => initDatabase(),
        applySettings: (settings) => {
          restoreAppSettings(settings)
          syncAudioCaptureEnabledFromSettings()
        }
      })
      if (restored && !operator.isDestroyed()) operator.reload()
      return restored
    } finally {
      setArchiveMaintenanceBackupBusy(false)
    }
  })
}

let backupBusy = false
function registerBackupHandler(channel: string, task: () => Promise<boolean>): void {
  const run = wrapHandler(async () => {
    if (backupBusy) throw new Error('Wait for the current backup or restore to finish.')
    backupBusy = true
    try {
      if (!(await task())) return { success: false, error: { message: 'Canceled' } }
      return undefined
    } finally {
      backupBusy = false
    }
  })
  ipcMain.handle(channel, (event) => {
    if (!isOperatorWebContents(event.sender))
      return {
        success: false,
        error: { message: 'Open backup settings in the operator workspace.' }
      }
    return run(event)
  })
}
