import { inferenceChecks } from '../ml/inferenceDiagnostics'
import fs from 'fs/promises'
import path from 'path'
import { app, screen } from 'electron'
import type { DiagnosticCheck, DiagnosticStatus } from '../../shared/diagnostics'
import { getSqlite } from '../../db'
import { getLogsDirectory } from './logger'
import { getFfmpegBinaryPaths } from '../../media/ffmpegService'

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

/** Probe whether a directory is creatable and writable. */
export async function isDirectoryWritable(dirPath: string): Promise<boolean> {
  try {
    await fs.mkdir(dirPath, { recursive: true })
    const probe = path.join(dirPath, `.versai-write-probe-${process.pid}`)
    await fs.writeFile(probe, 'ok', 'utf-8')
    await fs.unlink(probe)
    return true
  } catch {
    return false
  }
}

export function summarizeDisplays(displayCount: number): DiagnosticCheck {
  if (displayCount <= 0) {
    return {
      id: 'displays',
      label: 'Displays',
      level: 'fail',
      detail: 'No displays detected'
    }
  }
  if (displayCount === 1) {
    return {
      id: 'displays',
      label: 'Displays',
      level: 'warn',
      detail: '1 display — external outputs need a second screen'
    }
  }
  return {
    id: 'displays',
    label: 'Displays',
    level: 'ok',
    detail: `${displayCount} displays detected`
  }
}

export function summarizeBinaryPath(
  id: string,
  label: string,
  binaryPath: string | null | undefined,
  exists: boolean
): DiagnosticCheck {
  if (!binaryPath) {
    return { id, label, level: 'fail', detail: 'Path not configured' }
  }
  if (!exists) {
    return { id, label, level: 'fail', detail: `Missing: ${binaryPath}` }
  }
  return { id, label, level: 'ok', detail: binaryPath }
}

export function summarizeWritable(
  id: string,
  label: string,
  writable: boolean,
  targetPath: string
): DiagnosticCheck {
  if (!writable) {
    return { id, label, level: 'fail', detail: `Not writable: ${targetPath}` }
  }
  return { id, label, level: 'ok', detail: targetPath }
}

export function summarizeDatabase(
  dbPath: string,
  openOk: boolean,
  fileExists: boolean
): DiagnosticCheck {
  if (!openOk) {
    return {
      id: 'database',
      label: 'Database',
      level: 'fail',
      detail: fileExists ? `Failed to open ${dbPath}` : `Missing ${dbPath}`
    }
  }
  if (!fileExists) {
    return {
      id: 'database',
      label: 'Database',
      level: 'warn',
      detail: 'Database file not found yet (will be created on first use)'
    }
  }
  return {
    id: 'database',
    label: 'Database',
    level: 'ok',
    detail: dbPath
  }
}

/**
 * Collect pre-service system status: displays, DB, media folders, FFmpeg, logs.
 */
export async function collectDiagnosticStatus(): Promise<DiagnosticStatus> {
  const userData = app.getPath('userData')
  const dbPath = path.join(userData, 'database.db')
  const mediaUploads = path.join(userData, 'media', 'uploads')
  const mediaThumbnails = path.join(userData, 'media', 'thumbnails')
  const logsDir = getLogsDirectory()

  const displays = screen.getAllDisplays()
  const { ffmpeg, ffprobe } = getFfmpegBinaryPaths()

  const [dbExists, ffmpegExists, ffprobeExists, mediaWritable, thumbsWritable, logsWritable] =
    await Promise.all([
      pathExists(dbPath),
      pathExists(ffmpeg),
      pathExists(ffprobe),
      isDirectoryWritable(mediaUploads),
      isDirectoryWritable(mediaThumbnails),
      isDirectoryWritable(logsDir)
    ])

  let dbOpenOk = false
  try {
    const sqlite = getSqlite()
    sqlite.pragma('quick_check')
    dbOpenOk = true
  } catch {
    dbOpenOk = false
  }

  const checks: DiagnosticCheck[] = [
    summarizeDisplays(displays.length),
    summarizeDatabase(dbPath, dbOpenOk, dbExists),
    summarizeWritable('media-uploads', 'Media uploads folder', mediaWritable, mediaUploads),
    summarizeWritable(
      'media-thumbnails',
      'Media thumbnails folder',
      thumbsWritable,
      mediaThumbnails
    ),
    summarizeBinaryPath('ffmpeg', 'FFmpeg', ffmpeg, ffmpegExists),
    summarizeBinaryPath('ffprobe', 'FFprobe', ffprobe, ffprobeExists),
    summarizeWritable('logs', 'Logs folder', logsWritable, logsDir),
    ...inferenceChecks()
  ]

  return {
    checkedAt: new Date().toISOString(),
    checks
  }
}
