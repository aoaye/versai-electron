import type { ErrorInfo } from 'react'
import type { LogArea, LogLevel } from '../../../shared/diagnostics'
import { mapPanelErrorAreaToLogArea, type PanelErrorAreaId } from '../../../shared/diagnostics'

function safeInvokeLog(
  level: LogLevel,
  area: LogArea,
  message: string,
  meta?: Record<string, unknown>
): void {
  try {
    void window.api?.diagnostics?.log({ level, area, message, meta })
  } catch {
    // Renderer logging must never throw
  }
}

export const diagLog = {
  debug: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    safeInvokeLog('debug', area, message, meta),
  info: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    safeInvokeLog('info', area, message, meta),
  warn: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    safeInvokeLog('warn', area, message, meta),
  error: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    safeInvokeLog('error', area, message, meta)
}

/** Structured log for PanelErrorBoundary failures. */
export function logPanelError(error: Error, info: ErrorInfo, area: PanelErrorAreaId): void {
  diagLog.error(mapPanelErrorAreaToLogArea(area), error.message || 'Panel render error', {
    panelArea: area,
    name: error.name,
    stack: error.stack,
    componentStack: info.componentStack ?? undefined
  })
}

export async function openLogsFolder(): Promise<boolean> {
  const res = await window.api.diagnostics.openLogs()
  return res.success
}

export async function exportDiagnostics(): Promise<{
  success: boolean
  filePath?: string
  canceled?: boolean
  error?: string
}> {
  const res = await window.api.diagnostics.export()
  if (res.success && res.data) {
    return { success: true, filePath: res.data.filePath }
  }
  if (res.error?.message === 'Canceled') {
    return { success: false, canceled: true }
  }
  return { success: false, error: res.error?.message }
}

/** Sample main-process memory via diagnostics:memory (VRS-068). */
export async function sampleMemoryUsage(): Promise<{
  rss: number
  heapTotal: number
  heapUsed: number
  external: number
  arrayBuffers: number
} | null> {
  try {
    const res = await window.api?.diagnostics?.memory?.()
    if (res?.success && res.data) return res.data
  } catch {
    /* never throw from diagnostics helpers */
  }
  return null
}

/** Log a named duration (search / slide transition) to structured diagnostics. */
export function logPerfMs(
  name: 'search_ms' | 'slide_transition_ms',
  ms: number,
  meta?: Record<string, unknown>
): void {
  diagLog.debug('system', name, { [name]: ms, ...meta })
}
