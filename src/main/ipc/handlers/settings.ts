import { setLyricTrackingEnabled } from '../../lyricTracking/lyricTrackingHost'
import { getMainWindow } from '../../windowManager'
import { ipcMain } from 'electron'
import type { AppSettings } from '../../../shared/types'
import { getAppSettings, updateAppSettings } from '../../store'
import { applyVadSettings } from '../../audio/vadPipeline'
import { syncAudioCaptureEnabledFromSettings } from './audio'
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
import { getCueSchedulerService } from '../../timecodeCues/cueSchedulerService'
import {
  defaultTimecodeCuesSettings,
  TIMECODE_CUES_INTEGRATION_CAPABILITY,
  normalizeTimecodeCuesSettings
} from '../../../shared/timecodeCues'
import { CapabilityDeniedError } from '../../../shared/capabilities/enforce'
import { requireCapabilityForLiveSession } from '../../entitlements/capabilityGate'
import { normalizePerformanceMode } from '../../../shared/transcription'
import {
  customHotwordCanonicals,
  parseCustomHotwords
} from '../../../shared/transcription/customHotwords'
import { getHotwordCorrector } from '../../transcription/hotwordCorrector'
import { getTranscriptionHost } from '../../transcription/transcriptionHost'
import {
  normalizeInferenceDevicePreference,
  setInferenceDevicePreference
} from '../../ml/inferenceProvider'

function syncCustomHotwordsFromSettings(): void {
  const parsed = parseCustomHotwords(getAppSettings().customHotwords ?? '')
  getHotwordCorrector().setEntries(parsed.entries)
  void getTranscriptionHost()
    .setCustomVocabulary(customHotwordCanonicals(parsed.entries))
    .catch((err) => console.warn('[settings] failed to sync custom hotwords', err))
}

function maybeApplyCustomHotwords(
  settings: Partial<AppSettings>,
  clearKeys?: readonly string[]
): void {
  if (settings.customHotwords === undefined && !clearKeys?.includes('customHotwords')) return
  syncCustomHotwordsFromSettings()
}

function maybeApplyPerformanceMode(settings: Partial<AppSettings>): void {
  if (settings.performanceMode === undefined) return
  getTranscriptionHost().setPerformanceMode(normalizePerformanceMode(settings.performanceMode))
}

function maybeApplyInferenceDevicePreference(
  settings: Partial<AppSettings>,
  clearKeys?: readonly string[]
): void {
  if (
    settings.inferenceDevicePreference === undefined &&
    !clearKeys?.includes('inferenceDevicePreference')
  ) {
    return
  }
  setInferenceDevicePreference(
    normalizeInferenceDevicePreference(getAppSettings().inferenceDevicePreference)
  )
}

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

async function maybeApplyLocalControl(settings: Partial<AppSettings>): Promise<void> {
  if (settings.localControl === undefined) return
  const current = getAppSettings()
  await getLocalControlService().applySettings(current.localControl)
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

function maybeApplyTimecodeCues(settings: Partial<AppSettings>): void {
  if (settings.timecodeCues === undefined) return
  try {
    requireCapabilityForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
  } catch (err) {
    if (err instanceof CapabilityDeniedError) {
      return
    }
    throw err
  }
  const current = getAppSettings()
  const normalized = normalizeTimecodeCuesSettings(
    current.timecodeCues ?? defaultTimecodeCuesSettings()
  )
  getCueSchedulerService().applySettingsEnabled(normalized.enabled)
}

export function registerSettingsHandlers(): void {
  setInferenceDevicePreference(
    normalizeInferenceDevicePreference(getAppSettings().inferenceDevicePreference)
  )
  ipcMain.handle(
    'settings:get',
    wrapHandler(async (): Promise<AppSettings> => getAppSettings())
  )

  ipcMain.handle(
    'settings:update',
    async (event, settings: Partial<AppSettings> & { clearKeys?: string[] }) => {
      if (
        !settings ||
        typeof settings !== 'object' ||
        Array.isArray(settings) ||
        (settings.clearKeys !== undefined &&
          (!Array.isArray(settings.clearKeys) ||
            settings.clearKeys.some((key) => typeof key !== 'string')))
      ) {
        return { success: false, error: { message: 'Invalid settings update.' } }
      }
      for (const key of [
        'lyricTrackingEnabled',
        'voiceNavigationCuesEnabled',
        'automationLevel'
      ] as const) {
        if (!Object.hasOwn(settings, key) && !settings.clearKeys?.includes(key)) continue
        const main = getMainWindow()?.webContents
        if (
          !main ||
          event.sender !== main ||
          event.senderFrame !== main.mainFrame ||
          settings.clearKeys?.includes(key) ||
          (key === 'automationLevel'
            ? settings[key] !== 'suggestions_only'
            : typeof settings[key] !== 'boolean')
        ) {
          return { success: false, error: { message: 'Invalid live assistance preference.' } }
        }
      }
      if (
        settings &&
        (Object.hasOwn(settings, 'speakerDetectionEnabled') ||
          (Array.isArray(settings.clearKeys) &&
            settings.clearKeys.includes('speakerDetectionEnabled')))
      ) {
        const main = getMainWindow()?.webContents
        if (
          !main ||
          event.sender !== main ||
          event.senderFrame !== main.mainFrame ||
          typeof settings.speakerDetectionEnabled !== 'boolean'
        ) {
          return {
            success: false,
            error: { message: 'Only the operator can change speaker detection.' }
          }
        }
        // No unrelated side effects or optimistic acknowledgement for consent changes.
        if (Object.keys(settings).length !== 1)
          return { success: false, error: { message: 'Change speaker detection separately.' } }
        return wrapHandler(async () => {
          const { speakerDetectionEnabled } = settings
          const host = speakerDetectionEnabled
            ? null
            : await import('../../speakerDiarization/speakerDiarizationHost')
          updateAppSettings({ speakerDetectionEnabled })
          host?.cancelAllSpeakerDetection()
        })(event)
      }
      return wrapHandler(async (settings: Partial<AppSettings> & { clearKeys?: string[] }) => {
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
        if (patch.timecodeCues !== undefined) {
          try {
            requireCapabilityForLiveSession(TIMECODE_CUES_INTEGRATION_CAPABILITY)
            const current = getAppSettings()
            patch.timecodeCues = {
              ...normalizeTimecodeCuesSettings(current.timecodeCues),
              ...normalizeTimecodeCuesSettings(patch.timecodeCues)
            }
          } catch (err) {
            if (err instanceof CapabilityDeniedError) {
              delete patch.timecodeCues
            } else {
              throw err
            }
          }
        }
        updateAppSettings(patch)
        if (patch.lyricTrackingEnabled !== undefined)
          setLyricTrackingEnabled(patch.lyricTrackingEnabled)
        syncAudioCaptureEnabledFromSettings()
        maybeApplyVadSettings(patch)
        maybeApplyMidiControl(patch)
        maybeApplyLightingControl(patch)
        maybeApplyTimecodeCues(patch)
        maybeApplyPerformanceMode(patch)
        maybeApplyInferenceDevicePreference(patch, settings.clearKeys)
        maybeApplyCustomHotwords(patch, settings.clearKeys)
        await maybeApplyLocalControl(patch)
      })(event, settings)
    }
  )
}
