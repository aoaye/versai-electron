import { ipcMain } from 'electron'
import type { AppSettings } from '../../../shared/types'
import { getAppSettings, updateAppSettings } from '../../store'
import { applyVadSettings } from '../../audio/vadPipeline'
import { wrapHandler } from '../wrapHandler'
import { getLocalControlService } from '../../localControl/localControlService'
import { mergeLocalControlSettings } from '../../../shared/localControl'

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

function maybeApplyLocalControl(settings: Partial<AppSettings>): void {
  if (settings.localControl === undefined) return
  const current = getAppSettings()
  getLocalControlService().applySettingsSync(current.localControl)
}

export function registerSettingsHandlers(): void {
  ipcMain.handle(
    'settings:get',
    wrapHandler(async (): Promise<AppSettings> => getAppSettings())
  )

  ipcMain.handle(
    'settings:update',
    wrapHandler(async (settings: Partial<AppSettings> & { clearKeys?: string[] }) => {
      const patch = { ...settings }
      if (patch.localControl !== undefined) {
        const current = getAppSettings()
        patch.localControl = mergeLocalControlSettings(current.localControl, patch.localControl)
      }
      updateAppSettings(patch)
      maybeApplyVadSettings(patch)
      maybeApplyLocalControl(patch)
    })
  )
}
