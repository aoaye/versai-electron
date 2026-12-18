import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'

export interface UpdateStatus {
  status: 'available' | 'not-available'
  version?: string
  releaseNotes?: string
}

export function initAutoUpdater(): void {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false

  if (!app.isPackaged) {
    return
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  autoUpdater.logger = null as unknown as any
}

function formatReleaseNotes(releaseNotes: string | string[] | undefined): string | undefined {
  if (!releaseNotes) {
    return undefined
  }
  if (typeof releaseNotes === 'string') {
    return releaseNotes
  }
  return releaseNotes.join('\n\n')
}

function unavailableReason(): string | undefined {
  if (!app.isPackaged) return 'Auto updates are available only in packaged builds.'
  if (!process.resourcesPath || !existsSync(join(process.resourcesPath, 'app-update.yml'))) {
    return 'This build has no update feed configured.'
  }
  return undefined
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  const reason = unavailableReason()
  if (reason) return { status: 'not-available', releaseNotes: reason }

  const result = await autoUpdater.checkForUpdates()
  if (
    result?.isUpdateAvailable &&
    result.updateInfo &&
    result.updateInfo.version &&
    result.updateInfo.version !== app.getVersion()
  ) {
    return {
      status: 'available',
      version: result.updateInfo.version,
      releaseNotes: formatReleaseNotes(
        result.updateInfo.releaseNotes === null
          ? undefined
          : Array.isArray(result.updateInfo.releaseNotes)
            ? result.updateInfo.releaseNotes
                .map((note) => {
                  if (!note) return undefined
                  if (typeof note === 'string') return note
                  return (note as { note: string }).note
                })
                .filter((n): n is string => typeof n === 'string')
            : result.updateInfo.releaseNotes
      )
    }
  }

  return {
    status: 'not-available'
  }
}

export async function downloadUpdate(): Promise<void> {
  const reason = unavailableReason()
  if (reason) throw new Error(reason)

  await autoUpdater.downloadUpdate()
}

export async function installUpdate(): Promise<void> {
  const reason = unavailableReason()
  if (reason) throw new Error(reason)

  autoUpdater.quitAndInstall()
}
