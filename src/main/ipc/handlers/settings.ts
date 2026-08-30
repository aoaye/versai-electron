import { ipcMain } from 'electron'
import type { AppSettings } from '../../../shared/types'
import { getAppSettings, updateAppSettings } from '../../store'
import { applyVadSettings } from '../../audio/vadPipeline'
import { wrapHandler } from '../wrapHandler'

function maybeApplyVadSettings(settings: Partial<AppSettings>): void {
  if (settings.audioVadEnabled === undefined && settings.audioVadSensitivity === undefined) {
    return
  }
  const current = getAppSettings()
  applyVadSettings({
    audioVadEnabled: settings.audioVadEnabled ?? current.audioVadEnabled,
    audioVadSensitivity: settings.audioVadSensitivity ?? current.audioVadSensitivity
  })
}

export function registerSettingsHandlers(): void {
  ipcMain.handle(
    'settings:get',
    wrapHandler(async (): Promise<AppSettings> => getAppSettings())
  )

  ipcMain.handle(
    'settings:update',
    wrapHandler(async (settings: Partial<AppSettings> & { clearKeys?: string[] }) => {
      updateAppSettings(settings)
      maybeApplyVadSettings(settings)
    })
  )
}
