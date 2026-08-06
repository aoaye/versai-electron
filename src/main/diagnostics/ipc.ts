import { ipcMain, shell } from 'electron'
import fs from 'fs/promises'
import type { IpcResponse, LogArea, LogLevel, DiagnosticStatus } from '../../shared'
import { mapPanelErrorAreaToLogArea, type PanelErrorAreaId } from '../../shared/diagnostics'
import { getMainWindow } from '../windowManager'
import { exportDiagnosticsArchive } from './exportDiagnostics'
import { getLogsDirectory, getTodayLogPath, log, writeLog } from './logger'
import { collectDiagnosticStatus } from './status'

function isLogLevel(value: unknown): value is LogLevel {
  return value === 'debug' || value === 'info' || value === 'warn' || value === 'error'
}

function isLogArea(value: unknown): value is LogArea {
  return (
    value === 'presentation' ||
    value === 'outputs' ||
    value === 'media' ||
    value === 'database' ||
    value === 'files' ||
    value === 'settings' ||
    value === 'system'
  )
}

export function registerDiagnosticsHandlers(): void {
  ipcMain.handle(
    'diagnostics:log',
    async (
      _event,
      payload: {
        level: LogLevel
        area: LogArea
        message: string
        meta?: Record<string, unknown>
      }
    ): Promise<IpcResponse<void>> => {
      try {
        if (!payload || !isLogLevel(payload.level) || !isLogArea(payload.area)) {
          return { success: false, error: { message: 'Invalid log payload' } }
        }
        if (typeof payload.message !== 'string' || !payload.message.trim()) {
          return { success: false, error: { message: 'Log message required' } }
        }
        await writeLog(payload.level, payload.area, payload.message, payload.meta)
        return { success: true }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )

  ipcMain.handle('diagnostics:open-logs', async (): Promise<IpcResponse<string>> => {
    try {
      const logsDir = getLogsDirectory()
      await fs.mkdir(logsDir, { recursive: true })
      const today = getTodayLogPath()
      try {
        await fs.access(today)
        shell.showItemInFolder(today)
      } catch {
        shell.showItemInFolder(logsDir)
      }
      return { success: true, data: logsDir }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('diagnostics:export', async (): Promise<IpcResponse<{ filePath: string }>> => {
    try {
      const result = await exportDiagnosticsArchive(getMainWindow())
      if (result.canceled || !result.filePath) {
        return { success: false, error: { message: 'Canceled' } }
      }
      return { success: true, data: { filePath: result.filePath } }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      await log.error('system', 'Diagnostics export failed', { message })
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle('diagnostics:status', async (): Promise<IpcResponse<DiagnosticStatus>> => {
    try {
      const data = await collectDiagnosticStatus()
      return { success: true, data }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  })

  ipcMain.handle(
    'diagnostics:memory',
    async (): Promise<
      IpcResponse<{
        rss: number
        heapTotal: number
        heapUsed: number
        external: number
        arrayBuffers: number
      }>
    > => {
      try {
        const mem = process.memoryUsage()
        return {
          success: true,
          data: {
            rss: mem.rss,
            heapTotal: mem.heapTotal,
            heapUsed: mem.heapUsed,
            external: mem.external,
            arrayBuffers: mem.arrayBuffers
          }
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        return { success: false, error: { message } }
      }
    }
  )
}

/** Helper for main-process panel-area logging from IPC error paths. */
export function logPanelAreaError(
  panelArea: PanelErrorAreaId,
  message: string,
  meta?: Record<string, unknown>
): void {
  void log.error(mapPanelErrorAreaToLogArea(panelArea), message, meta)
}
