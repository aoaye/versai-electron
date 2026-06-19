import { ipcMain, dialog, screen, BrowserWindow, app } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import {
  AppSettings,
  DisplayInfo,
  IpcResponse,
  ProjectMetadata,
  ProjectData,
  ProjectItem,
  ProjectSlide,
  UpdateStatus
} from '../shared/types'
import { loadAppConfig } from './config'
import { getAppSettings, updateAppSettings, restoreAppSettings } from './store'
import { checkForUpdates, downloadUpdate, installUpdate } from './updateManager'
import { getSqlite, closeDatabase, initDatabase } from '../db'

export function registerIpcHandlers(): void {
  // Config handler (existing)
  ipcMain.handle('get-config', async () => {
    return loadAppConfig()
  })

  // --- Filesystem ---
  ipcMain.handle('fs:selectDirectory', async (): Promise<IpcResponse<string>> => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory']
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: { message: 'Selection canceled' } }
      }
      return { success: true, data: result.filePaths[0] }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Displays ---
  ipcMain.handle('display:getScreens', async (): Promise<IpcResponse<DisplayInfo[]>> => {
    try {
      const displays = screen.getAllDisplays().map((d) => ({
        id: d.id,
        label: d.label || `Display ${d.id}`,
        bounds: d.bounds,
        isPrimary: d.id === screen.getPrimaryDisplay().id
      }))
      return { success: true, data: displays }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('display:getPrimaryScreen', async (): Promise<IpcResponse<DisplayInfo>> => {
    try {
      const display = screen.getPrimaryDisplay()
      return {
        success: true,
        data: {
          id: display.id,
          label: display.label || `Display ${display.id}`,
          bounds: display.bounds,
          isPrimary: true
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Settings ---
  ipcMain.handle('settings:get', async (): Promise<IpcResponse<AppSettings>> => {
    return {
      success: true,
      data: getAppSettings()
    }
  })

  ipcMain.handle(
    'settings:update',
    async (_event, settings: Partial<AppSettings>): Promise<IpcResponse<void>> => {
      try {
        updateAppSettings(settings)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Update Actions ---
  ipcMain.handle('app:checkForUpdates', async (): Promise<IpcResponse<UpdateStatus>> => {
    try {
      const data = await checkForUpdates()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('app:downloadUpdate', async (): Promise<IpcResponse<void>> => {
    try {
      await downloadUpdate()
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('app:installUpdate', async (): Promise<IpcResponse<void>> => {
    try {
      await installUpdate()
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  // --- Database ---
  ipcMain.handle(
    'db:query',
    async (_event, sql: string, params: unknown[] = []): Promise<IpcResponse<unknown[]>> => {
      try {
        const sqlite = getSqlite()
        const stmt = sqlite.prepare(sql)
        const data = stmt.all(...params)
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'db:execute',
    async (_event, sql: string, params: unknown[] = []): Promise<IpcResponse<void>> => {
      try {
        const sqlite = getSqlite()
        const stmt = sqlite.prepare(sql)
        stmt.run(...params)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Project Save & Load ---
  ipcMain.handle(
    'project:open',
    async (_event, dirPath: string): Promise<IpcResponse<ProjectData>> => {
      try {
        const files = await fs.readdir(dirPath)
        const planFiles = files.filter((f) => f.startsWith('plan_') && f.endsWith('.json'))

        if (planFiles.length === 0) {
          // If no plans found, automatically create an initial blank plan inside this directory
          const folderName = path.basename(dirPath)
          const metadata: ProjectMetadata = {
            id: `project-${Date.now()}`,
            name: folderName,
            path: dirPath,
            lastModified: Date.now()
          }
          const data: ProjectData = {
            metadata,
            items: [],
            slidesData: {}
          }
          await fs.writeFile(
            path.join(dirPath, `plan_${metadata.lastModified}.json`),
            JSON.stringify(data, null, 2),
            'utf-8'
          )
          return { success: true, data }
        }

        // Parse timestamps from plan filenames
        const planWithTimes = planFiles.map((file) => {
          const cleaned = file.replace('plan_', '').replace('.json', '')
          const ts = parseInt(cleaned, 10)
          return { file, ts: isNaN(ts) ? 0 : ts }
        })

        // Sort plans chronologically descending (latest first)
        planWithTimes.sort((a, b) => b.ts - a.ts)
        const latestPlanFile = planWithTimes[0].file

        const content = await fs.readFile(path.join(dirPath, latestPlanFile), 'utf-8')
        const data = JSON.parse(content) as ProjectData

        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'project:create',
    async (_event, name: string, dirPath: string): Promise<IpcResponse<ProjectData>> => {
      try {
        await fs.mkdir(dirPath, { recursive: true })
        const metadata: ProjectMetadata = {
          id: `project-${Date.now()}`,
          name,
          path: dirPath,
          lastModified: Date.now()
        }
        const data: ProjectData = {
          metadata,
          items: [],
          slidesData: {}
        }
        await fs.writeFile(
          path.join(dirPath, `plan_${metadata.lastModified}.json`),
          JSON.stringify(data, null, 2),
          'utf-8'
        )
        return { success: true, data }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle(
    'project:save',
    async (
      _event,
      metadata: ProjectMetadata,
      items: ProjectItem[],
      slidesData: Record<string, ProjectSlide[]>
    ): Promise<IpcResponse<ProjectMetadata>> => {
      try {
        const timestamp = Date.now()
        const updatedMetadata: ProjectMetadata = {
          ...metadata,
          lastModified: timestamp
        }
        const data: ProjectData = {
          metadata: updatedMetadata,
          items,
          slidesData
        }
        await fs.mkdir(metadata.path, { recursive: true })
        await fs.writeFile(
          path.join(metadata.path, `plan_${timestamp}.json`),
          JSON.stringify(data, null, 2),
          'utf-8'
        )
        console.log(`Saved plan timestamped version plan_${timestamp}.json at ${metadata.path}`)
        return { success: true, data: updatedMetadata }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Filesystem Helpers ---
  ipcMain.handle('fs:readFile', async (_event, path: string): Promise<IpcResponse<string>> => {
    try {
      const content = await fs.readFile(path, 'utf-8')
      return { success: true, data: content }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'fs:writeFile',
    async (_event, path: string, content: string): Promise<IpcResponse<void>> => {
      try {
        await fs.writeFile(path, content, 'utf-8')
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  // --- Backup & Restore ---
  ipcMain.handle('app:exportBackup', async (): Promise<IpcResponse<void>> => {
    try {
      const result = await dialog.showSaveDialog({
        title: 'Export VersAI Backup',
        defaultPath: 'versai-backup.versai',
        filters: [{ name: 'VersAI Backup', extensions: ['versai'] }]
      })

      if (result.canceled || !result.filePath) {
        return { success: false, error: { message: 'Canceled' } }
      }

      // Read database file
      const dbPath = path.join(app.getPath('userData'), 'database.db')
      let dbBuffer: Buffer
      try {
        dbBuffer = await fs.readFile(dbPath)
      } catch {
        dbBuffer = Buffer.alloc(0) // If database file doesn't exist yet
      }

      // Prepare backup payload
      const backupPayload = {
        version: 1,
        exportedAt: Date.now(),
        database: dbBuffer.toString('base64'),
        settings: getAppSettings()
      }

      await fs.writeFile(result.filePath, JSON.stringify(backupPayload, null, 2), 'utf-8')
      return { success: true }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('app:importBackup', async (): Promise<IpcResponse<void>> => {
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

      // Validation
      if (
        !backupPayload.version ||
        backupPayload.database === undefined ||
        !backupPayload.settings
      ) {
        return { success: false, error: { message: 'Invalid backup file format' } }
      }

      // 1. Close active database connection to unlock file
      closeDatabase()

      // 2. Overwrite database file
      const dbPath = path.join(app.getPath('userData'), 'database.db')
      const dbBuffer = Buffer.from(backupPayload.database, 'base64')
      await fs.writeFile(dbPath, dbBuffer)

      // 3. Restore settings in store
      restoreAppSettings(backupPayload.settings)

      // 4. Re-open database
      initDatabase()

      // 5. Reload focused window to apply settings and database changes
      const focusedWindow = BrowserWindow.getFocusedWindow()
      if (focusedWindow) {
        focusedWindow.reload()
      } else {
        app.relaunch()
        app.exit(0)
      }

      return { success: true }
    } catch (error: unknown) {
      // Ensure database is at least re-initialized in case of errors
      try {
        initDatabase()
      } catch {
        // Fallback: ignore re-initialization error if already active
      }
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })
}
