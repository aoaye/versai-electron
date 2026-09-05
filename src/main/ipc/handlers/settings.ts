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
import { getLightingControlService } from '../../lightingControl/lightingControlService'
import {
  defaultLightingControlSettings,
  LIGHTING_INTEGRATION_CAPABILITY,
  normalizeLightingControlSettings
} from '../../../shared/lightingControl'
import { CapabilityDeniedError } from '../../../shared/capabilities/enforce'
import { requireCapabilityForLiveSession } from '../../entitlements/capabilityGate'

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

function maybeApplyLightingControl(settings: Partial<AppSettings>): void {
  if (settings.lightingControl === undefined) return
  try {
    requireCapabilityForLiveSession(LIGHTING_INTEGRATION_CAPABILITY)
  } catch (err) {
    if (err instanceof CapabilityDeniedError) {
      // Ignore enable attempts when capability is denied — keep prior runtime state.
      return
    }
    throw err
  }
  const current = getAppSettings()
  const normalized = normalizeLightingControlSettings(
    current.lightingControl ?? defaultLightingControlSettings()
  )
  getLightingControlService().applySettingsEnabled(normalized.enabled)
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
      if (patch.lightingControl !== undefined) {
        try {
          requireCapabilityForLiveSession(LIGHTING_INTEGRATION_CAPABILITY)
          const current = getAppSettings()
          patch.lightingControl = {
            ...normalizeLightingControlSettings(current.lightingControl),
            ...normalizeLightingControlSettings(patch.lightingControl)
          }
        } catch (err) {
          if (err instanceof CapabilityDeniedError) {
            delete patch.lightingControl
          } else {
            throw err
          }
        }
      }
      updateAppSettings(patch)
      maybeApplyVadSettings(patch)
      maybeApplyLocalControl(patch)
      maybeApplyMidiControl(patch)
      maybeApplyLightingControl(patch)
    })
  )
}
