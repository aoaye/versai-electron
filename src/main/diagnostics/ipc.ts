import { ipcMain, shell } from 'electron'
import fs from 'fs/promises'
import type { IpcResponse, LogArea, LogLevel, DiagnosticStatus } from '../../shared'
import { mapPanelErrorAreaToLogArea, type PanelErrorAreaId } from '../../shared/diagnostics'
import { getMainWindow } from '../windowManager'
import { wrapHandler } from '../ipc/wrapHandler'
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
    value === 'system' ||
    value === 'audio' ||
    value === 'transcription'
  )
}

export function registerDiagnosticsHandlers(): void {
  ipcMain.handle(
    'diagnostics:log',
    wrapHandler(
      async (payload: {
        level: LogLevel
        area: LogArea
        message: string
        meta?: Record<string, unknown>
      }): Promise<void | IpcResponse<void>> => {
        if (!payload || !isLogLevel(payload.level) || !isLogArea(payload.area)) {
          return { success: false, error: { message: 'Invalid log payload' } }
        }
        if (typeof payload.message !== 'string' || !payload.message.trim()) {
          return { success: false, error: { message: 'Log message required' } }
        }
        await writeLog(payload.level, payload.area, payload.message, payload.meta)
      }
    )
  )

  ipcMain.handle(
    'diagnostics:open-logs',
    wrapHandler(async (): Promise<string> => {
      const logsDir = getLogsDirectory()
      await fs.mkdir(logsDir, { recursive: true })
      const today = getTodayLogPath()
      try {
        await fs.access(today)
        shell.showItemInFolder(today)
      } catch {
        shell.showItemInFolder(logsDir)
      }
      return logsDir
    })
  )

  ipcMain.handle(
    'diagnostics:export',
    wrapHandler(async (): Promise<IpcResponse<{ filePath: string }> | { filePath: string }> => {
      try {
        const result = await exportDiagnosticsArchive(getMainWindow())
        if (result.canceled || !result.filePath) {
          return { success: false, error: { message: 'Canceled' } }
        }
        return { filePath: result.filePath }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        await log.error('system', 'Diagnostics export failed', { message })
        throw error
      }
    })
  )

  ipcMain.handle(
    'diagnostics:status',
    wrapHandler(async (): Promise<DiagnosticStatus> => collectDiagnosticStatus())
  )

  ipcMain.handle(
    'diagnostics:memory',
    wrapHandler(async () => {
      const mem = process.memoryUsage()
      return {
        rss: mem.rss,
        heapTotal: mem.heapTotal,
        heapUsed: mem.heapUsed,
        external: mem.external,
        arrayBuffers: mem.arrayBuffers
      }
    })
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
