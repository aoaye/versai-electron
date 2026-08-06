import fs from 'fs'
import fsPromises from 'fs/promises'
import path from 'path'
import { app } from 'electron'
import {
  formatLogLine,
  parseVersaiLogDate,
  versaiLogFileName,
  type LogArea,
  type LogEntry,
  type LogLevel
} from '../../shared/diagnostics'

/** Keep this many calendar days of log files (today inclusive). */
export const LOG_RETENTION_DAYS = 14

let trimScheduled = false

export function getLogsDirectory(): string {
  return app.getPath('logs')
}

export function getTodayLogPath(): string {
  return path.join(getLogsDirectory(), versaiLogFileName())
}

function buildEntry(
  level: LogLevel,
  area: LogArea,
  message: string,
  meta?: Record<string, unknown>
): LogEntry {
  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    area,
    message
  }
  if (meta && Object.keys(meta).length > 0) {
    entry.meta = meta
  }
  return entry
}

/**
 * Append a structured JSONL log entry under `app.getPath('logs')`.
 * Failures are swallowed so logging never breaks the app.
 */
export async function writeLog(
  level: LogLevel,
  area: LogArea,
  message: string,
  meta?: Record<string, unknown>
): Promise<void> {
  try {
    const dir = getLogsDirectory()
    await fsPromises.mkdir(dir, { recursive: true })
    const entry = buildEntry(level, area, message, meta)
    await fsPromises.appendFile(getTodayLogPath(), formatLogLine(entry), 'utf-8')
    scheduleTrimOldLogs()
  } catch {
    // Logging must never throw into callers
  }
}

export function writeLogSync(
  level: LogLevel,
  area: LogArea,
  message: string,
  meta?: Record<string, unknown>
): void {
  try {
    const dir = getLogsDirectory()
    fs.mkdirSync(dir, { recursive: true })
    const entry = buildEntry(level, area, message, meta)
    fs.appendFileSync(getTodayLogPath(), formatLogLine(entry), 'utf-8')
    scheduleTrimOldLogs()
  } catch {
    // ignore
  }
}

export const log = {
  debug: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    writeLog('debug', area, message, meta),
  info: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    writeLog('info', area, message, meta),
  warn: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    writeLog('warn', area, message, meta),
  error: (area: LogArea, message: string, meta?: Record<string, unknown>) =>
    writeLog('error', area, message, meta)
}

function scheduleTrimOldLogs(): void {
  if (trimScheduled) return
  trimScheduled = true
  setImmediate(() => {
    trimScheduled = false
    void trimOldLogFiles(LOG_RETENTION_DAYS)
  })
}

/** Delete `versai-YYYY-MM-DD.log` files older than `retentionDays`. */
export async function trimOldLogFiles(retentionDays: number = LOG_RETENTION_DAYS): Promise<number> {
  const dir = getLogsDirectory()
  let deleted = 0
  let names: string[]
  try {
    names = await fsPromises.readdir(dir)
  } catch {
    return 0
  }

  const cutoff = new Date()
  cutoff.setHours(0, 0, 0, 0)
  cutoff.setDate(cutoff.getDate() - (retentionDays - 1))
  const cutoffKey = versaiLogFileName(cutoff).slice(6, 16) // YYYY-MM-DD

  for (const name of names) {
    const dateKey = parseVersaiLogDate(name)
    if (!dateKey) continue
    if (dateKey < cutoffKey) {
      try {
        await fsPromises.unlink(path.join(dir, name))
        deleted += 1
      } catch {
        // ignore
      }
    }
  }
  return deleted
}

/** List recent log file paths (newest first), up to `maxDays`. */
export async function listRecentLogFiles(maxDays: number = 7): Promise<string[]> {
  const dir = getLogsDirectory()
  let names: string[]
  try {
    names = await fsPromises.readdir(dir)
  } catch {
    return []
  }

  const dated = names
    .map((name) => {
      const dateKey = parseVersaiLogDate(name)
      return dateKey ? { name, dateKey, full: path.join(dir, name) } : null
    })
    .filter((x): x is { name: string; dateKey: string; full: string } => x !== null)
    .sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0))

  return dated.slice(0, maxDays).map((x) => x.full)
}
