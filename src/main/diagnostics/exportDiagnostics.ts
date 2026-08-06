import fs from 'fs/promises'
import path from 'path'
import { app, dialog, BrowserWindow } from 'electron'
import AdmZip from 'adm-zip'
import { getCrashRecoveryPath } from '../crashRecovery'
import { collectDiagnosticStatus } from './status'
import { getLogsDirectory, listRecentLogFiles, log } from './logger'
import { getFfmpegBinaryPaths } from '../../media/ffmpegService'
import type { DiagnosticStatus } from '../../shared/diagnostics'

export interface DiagnosticsManifest {
  exportedAt: string
  appVersion: string
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
  platform: string
  arch: string
  logsDirectory: string
  ffmpegPath: string
  ffprobePath: string
  status: DiagnosticStatus
}

/**
 * Build a support zip: recent JSONL logs + crash-recovery.json + manifest.
 * Excludes full database and media libraries.
 */
export async function exportDiagnosticsArchive(
  parentWindow?: BrowserWindow | null
): Promise<{ canceled: boolean; filePath?: string }> {
  const defaultName = `versai-diagnostics-${new Date().toISOString().slice(0, 10)}.zip`
  const dialogOpts = {
    title: 'Export VersAI Diagnostics',
    defaultPath: defaultName,
    filters: [{ name: 'Diagnostics Zip', extensions: ['zip'] }]
  }
  const result = parentWindow
    ? await dialog.showSaveDialog(parentWindow, dialogOpts)
    : await dialog.showSaveDialog(dialogOpts)

  if (result.canceled || !result.filePath) {
    return { canceled: true }
  }

  const status = await collectDiagnosticStatus()
  const { ffmpeg, ffprobe } = getFfmpegBinaryPaths()

  const manifest: DiagnosticsManifest = {
    exportedAt: new Date().toISOString(),
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    chromeVersion: process.versions.chrome,
    nodeVersion: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    logsDirectory: getLogsDirectory(),
    ffmpegPath: ffmpeg,
    ffprobePath: ffprobe,
    status
  }

  const zip = new AdmZip()
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'))

  const logFiles = await listRecentLogFiles(7)
  for (const filePath of logFiles) {
    try {
      const buf = await fs.readFile(filePath)
      zip.addFile(path.join('logs', path.basename(filePath)), buf)
    } catch {
      // skip unreadable
    }
  }

  const crashPath = getCrashRecoveryPath()
  try {
    const crashBuf = await fs.readFile(crashPath)
    zip.addFile('crash-recovery.json', crashBuf)
  } catch {
    zip.addFile(
      'crash-recovery.json',
      Buffer.from(JSON.stringify({ note: 'No crash-recovery.json present' }, null, 2), 'utf-8')
    )
  }

  zip.writeZip(result.filePath)
  await log.info('system', 'Diagnostics archive exported', { filePath: result.filePath })
  return { canceled: false, filePath: result.filePath }
}
