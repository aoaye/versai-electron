/** Structured logging + diagnostics types (VRS-065). */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export type LogArea =
  | 'presentation'
  | 'outputs'
  | 'media'
  | 'database'
  | 'files'
  | 'settings'
  | 'system'
  | 'audio'
  | 'transcription'

export interface LogEntry {
  ts: string
  level: LogLevel
  area: LogArea
  message: string
  meta?: Record<string, unknown>
}

export type DiagnosticCheckLevel = 'ok' | 'warn' | 'fail'

export interface DiagnosticCheck {
  id: string
  label: string
  level: DiagnosticCheckLevel
  detail?: string
}

export interface DiagnosticStatus {
  checkedAt: string
  checks: DiagnosticCheck[]
}

/** Panel error areas from VRS-064 → log areas for structured logging. */
export type PanelErrorAreaId =
  | 'media'
  | 'displays'
  | 'database'
  | 'import'
  | 'service'
  | 'scripture'
  | 'editors'
  | 'transcription'

export const PANEL_ERROR_AREA_TO_LOG_AREA: Record<PanelErrorAreaId, LogArea> = {
  media: 'media',
  displays: 'outputs',
  database: 'database',
  import: 'files',
  service: 'presentation',
  scripture: 'presentation',
  editors: 'presentation',
  transcription: 'transcription'
}

export function mapPanelErrorAreaToLogArea(area: PanelErrorAreaId): LogArea {
  return PANEL_ERROR_AREA_TO_LOG_AREA[area]
}

export function formatLogLine(entry: LogEntry): string {
  return `${JSON.stringify(entry)}\n`
}

export function parseLogLine(line: string): LogEntry | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  try {
    const parsed = JSON.parse(trimmed) as Partial<LogEntry>
    if (
      typeof parsed.ts !== 'string' ||
      typeof parsed.level !== 'string' ||
      typeof parsed.area !== 'string' ||
      typeof parsed.message !== 'string'
    ) {
      return null
    }
    const entry: LogEntry = {
      ts: parsed.ts,
      level: parsed.level as LogLevel,
      area: parsed.area as LogArea,
      message: parsed.message
    }
    if (parsed.meta && typeof parsed.meta === 'object') {
      entry.meta = parsed.meta as Record<string, unknown>
    }
    return entry
  } catch {
    return null
  }
}

/** Match `versai-YYYY-MM-DD.log` filenames. */
export const VERS_AI_LOG_FILENAME_RE = /^versai-(\d{4}-\d{2}-\d{2})\.log$/

export function versaiLogFileName(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `versai-${y}-${m}-${d}.log`
}

export function parseVersaiLogDate(fileName: string): string | null {
  const match = VERS_AI_LOG_FILENAME_RE.exec(fileName)
  return match ? match[1] : null
}
