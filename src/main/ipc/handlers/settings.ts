import { ipcMain } from 'electron'
import type { AppSettings } from '../../../shared/types'
import { getAppSettings, updateAppSettings } from '../../store'
import { applyVadSettings } from '../../audio/vadPipeline'
import { wrapHandler } from '../wrapHandler'
import { getLocalControlService } from '../../localControl/localControlService'
import { mergeLocalControlSettings } from '../../../shared/localControl'
import { getMidiControlService } from '../../midiControl/midiControlService'
import {
  defaultMidiControlSettings,
  normalizeMidiControlSettings
} from '../../../shared/midiControl'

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

function maybeApplyMidiControl(settings: Partial<AppSettings>): void {
  if (settings.midiControl === undefined) return
  const current = getAppSettings()
  const normalized = normalizeMidiControlSettings(
    current.midiControl ?? defaultMidiControlSettings()
  )
  getMidiControlService().applySettingsEnabled(normalized.enabled)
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
      if (patch.midiControl !== undefined) {
        const current = getAppSettings()
        patch.midiControl = {
          ...normalizeMidiControlSettings(current.midiControl),
          ...normalizeMidiControlSettings(patch.midiControl)
        }
      }
      updateAppSettings(patch)
      maybeApplyVadSettings(patch)
      maybeApplyLocalControl(patch)
      maybeApplyMidiControl(patch)
    })
  )
}
