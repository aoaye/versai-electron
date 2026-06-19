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

function formatFilename(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const yy = String(date.getFullYear() % 100).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const MM = String(date.getMinutes()).padStart(2, '0')
  return `plan_${dd}-${mm}-${yy}_${hh}_${MM}.json`
}

function parseTimestampFromFilename(filename: string): number {
  const base = path.basename(filename)
  const match = base.match(/^plan_(\d{2})-(\d{2})-(\d{2})_(\d{2})_(\d{2})\.json$/)
  if (!match) return 0
  const [, dd, mm, yy, hh, MM] = match
  const date = new Date(
    2000 + parseInt(yy, 10),
    parseInt(mm, 10) - 1,
    parseInt(dd, 10),
    parseInt(hh, 10),
    parseInt(MM, 10)
  )
  return date.getTime()
}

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

  ipcMain.handle(
    'fs:selectFile',
    async (
      _event,
      filters?: { name: string; extensions: string[] }[]
    ): Promise<IpcResponse<string>> => {
      try {
        const result = await dialog.showOpenDialog({
          properties: ['openFile'],
          filters: filters || [{ name: 'All Files', extensions: ['*'] }]
        })
        if (result.canceled || result.filePaths.length === 0) {
          return { success: false, error: { message: 'Selection canceled' } }
        }
        return { success: true, data: result.filePaths[0] }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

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
    async (_event, targetPath: string): Promise<IpcResponse<ProjectData>> => {
      try {
        const stats = await fs.stat(targetPath)
        let filePath = targetPath

        if (stats.isDirectory()) {
          const files = await fs.readdir(targetPath)
          const planFiles = files.filter((f) =>
            /^plan_\d{2}-\d{2}-\d{2}_\d{2}_\d{2}\.json$/.test(f)
          )

          if (planFiles.length === 0) {
            // Check if there are generic/legacy plan_*.json files
            const fallbackFiles = files.filter((f) => f.startsWith('plan_') && f.endsWith('.json'))
            if (fallbackFiles.length === 0) {
              // Automatically create an initial blank plan inside this directory
              const folderName = path.basename(targetPath)
              const metadata: ProjectMetadata = {
                id: `project-${Date.now()}`,
                name: folderName,
                path: targetPath,
                lastModified: Date.now()
              }
              const data: ProjectData = {
                metadata,
                items: [],
                slidesData: {}
              }
              const timestampName = formatFilename(new Date())
              await fs.writeFile(
                path.join(targetPath, timestampName),
                JSON.stringify(data, null, 2),
                'utf-8'
              )
              return { success: true, data }
            } else {
              // Sort legacy files by modification time
              const planWithStats = await Promise.all(
                fallbackFiles.map(async (file) => {
                  const s = await fs.stat(path.join(targetPath, file))
                  return { file, time: s.mtimeMs }
                })
              )
              planWithStats.sort((a, b) => b.time - a.time)
              filePath = path.join(targetPath, planWithStats[0].file)
            }
          } else {
            // Sort by parsing custom format timestamp
            const planWithTimes = planFiles.map((file) => {
              return { file, ts: parseTimestampFromFilename(file) }
            })
            planWithTimes.sort((a, b) => b.ts - a.ts)
            filePath = path.join(targetPath, planWithTimes[0].file)
          }
        }

        const content = await fs.readFile(filePath, 'utf-8')
        const data = JSON.parse(content) as ProjectData

        // Validate plan file schema/data structure to avoid loading random files!
        if (!data || !data.metadata || !data.metadata.id || !Array.isArray(data.items)) {
          return { success: false, error: { message: 'Invalid VersAI plan file format' } }
        }

        // Standardize metadata path to point to parent directory of the plan file
        data.metadata.path = path.dirname(filePath)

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
        const filename = formatFilename(new Date())
        await fs.writeFile(path.join(dirPath, filename), JSON.stringify(data, null, 2), 'utf-8')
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
        const filename = formatFilename(new Date(timestamp))
        await fs.writeFile(
          path.join(metadata.path, filename),
          JSON.stringify(data, null, 2),
          'utf-8'
        )
        console.log(`Saved plan timestamped version ${filename} at ${metadata.path}`)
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
