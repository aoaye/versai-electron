import Store from 'electron-store'
import { AppSettings, WindowState, normalizeInferenceDevicePreference } from '../shared/types'
import {
  DEFAULT_OUTPUT_ASPECT_RATIO,
  normalizeOutputAspectRatio
} from '../shared/outputAspectRatio'
import { DEFAULT_SHORTCUTS } from '../shared/keyboardShortcuts'
import { DEFAULT_PANEL_STATES, mergePanelStates, normalizePanelStates } from '../shared/panelStates'
import { migrateLegacyAsrSettings } from '../shared/transcription'
import { normalizeCustomHotwordsSetting } from '../shared/transcription/customHotwords'
import { normalizeScriptureFollowAlongMode } from '../shared/liveSuggestions/verseFollowAlong'
import {
  createDefaultWorkspaceLayoutSnapshot,
  migrateLegacyWorkspaceLayout,
  normalizeWorkspaceLayoutSnapshot,
  resolveWorkspaceLayoutInput,
  type WorkspaceLayoutSnapshot
} from '../shared/workspaceLayoutSnapshot'

let _store: Store<{ windowState: WindowState; appSettings: AppSettings }> | null = null

function resolveWorkspaceLayout(settings: AppSettings): {
  layout: WorkspaceLayoutSnapshot | undefined
  persist: boolean
  invalidReason?: string
} {
  const resolved = resolveWorkspaceLayoutInput(settings.workspaceLayout)
  if (resolved.kind === 'valid') {
    return { layout: resolved.snapshot, persist: false }
  }
  if (resolved.kind === 'invalid') {
    // Present but unusable — replace with default; never re-migrate over a future blob.
    return {
      layout: createDefaultWorkspaceLayoutSnapshot({ __versaiPendingDefault: true }),
      persist: true,
      invalidReason: resolved.reason
    }
  }
  // Absent: one-shot migrate from legacy panes when available.
  if (settings.panelStates || settings.leftPanelOrder) {
    return {
      layout: migrateLegacyWorkspaceLayout({
        panelStates: settings.panelStates,
        leftPanelOrder: settings.leftPanelOrder,
        leftPanelCollapsed: settings.leftPanelCollapsed,
        liveTranscriptVisible: settings.liveTranscriptVisible
      }),
      persist: true
    }
  }
  return { layout: undefined, persist: false }
}

function getStore(): Store<{ windowState: WindowState; appSettings: AppSettings }> {
  if (!_store) {
    _store = new Store<{ windowState: WindowState; appSettings: AppSettings }>({
      name: 'window-state',
      defaults: {
        windowState: {
          width: 1440,
          height: 900
        },
        appSettings: {
          theme: 'system',
          language: 'en',
          autoUpdate: false,
          panelStates: DEFAULT_PANEL_STATES,
          workspaceLayout: createDefaultWorkspaceLayoutSnapshot({ __versaiPendingDefault: true }),
          selectedTab: 'buttons',
          scriptureVerseLayout: 'per-verse',
          scriptureViewerColumns: 1,
          scriptureBrowseMode: 'chapter',
          recentProjects: [],
          startupBehavior: 'dashboard',
          performanceMode: 'basic',
          churchLogoPath: '',
          defaultPresentationFont: 'sans',
          outputAspectRatio: DEFAULT_OUTPUT_ASPECT_RATIO,
          audioCaptureEnabled: false,
          audioInputDeviceId: '',
          audioProcessingEnabled: true,
          audioVadEnabled: true,
          audioVadSensitivity: 0.35,
          liveTranscriptVisible: true,
          liveTranscriptionBackend: 'zipformer-en',
          spokenLanguage: { mode: 'fixed', language: 'en' },
          asrTierMigrated: true,
          liveAsrDefaultMigrated: true,
          leftPanelOrder: ['service-flow', 'library-browser', 'live-transcript'],
          leftPanelCollapsed: {
            'service-flow': false,
            'library-browser': false,
            'live-transcript': true
          },
          speakerDetectionEnabled: false,
          recordingEnabledDefault: false,
          recordingRetentionDays: 30,
          recordingMaxGb: 10,
          transcriptRetentionMode: 'OFF',
          transcriptRetentionDays: 30,
          transcriptRetentionMaxMb: 100,
          desiredEmbeddingTier: 'balanced',
          automationLevel: 'suggestions_only',
          liveSuggestionDiagnosticsEnabled: false,
          inferenceDevicePreference: 'auto',
          autoAddLiveSuggestionsToAgenda: false,
          lyricTrackingDiagnosticsEnabled: false,
          scriptureFollowAlongMode: 'off',
          voiceNavigationCuesEnabled: true,
          lyricTrackingEnabled: true,
          ltcEnabled: false,
          ltcAudioDeviceId: '',
          ltcChannelIndex: 0,
          ltcExpectedFrameRate: 'auto',
          mtcEnabled: false,
          mtcMidiPortId: '',
          mtcExpectedFrameRate: 'auto',
          timeCodeUserOffsetUs: 0,
          timeCodeFreewheelMs: 2000,
          timeCodeDiagnosticsEnabled: false,
          advancedMode: false,
          promptBeforeAutoStartService: true,
          localControl: {
            enabled: false,
            bindMode: 'loopback',
            port: 18981,
            maxPayloadBytes: 64 * 1024,
            rateLimitPerSec: 30,
            outboundQueueCapacity: 64,
            lanExposureAcknowledgedAtMs: null
          },
          midiControl: {
            enabled: false
          },
          lightingControl: {
            enabled: false
          },
          timecodeCues: {
            enabled: false
          },
          customHotwords: '',
          shortcuts: { ...DEFAULT_SHORTCUTS }
        }
      }
    })
  }
  return _store
}

export function getStoredWindowState(): WindowState {
  return getStore().get('windowState')
}

export function setStoredWindowState(state: WindowState): void {
  getStore().set('windowState', state)
}

export function getAppSettings(): AppSettings {
  let settings = getStore().get('appSettings')
  // AI-03: persisted installs still hold the old moonshine/whisper default. Move them to the
  // streaming Zipformer once; afterwards an explicit Moonshine choice is respected.
  const legacyBackend = settings.liveTranscriptionBackend as string | undefined
  if (
    !settings.liveAsrDefaultMigrated &&
    (legacyBackend === 'moonshine-base' || legacyBackend === 'whisper-tiny-en')
  ) {
    settings = {
      ...settings,
      liveTranscriptionBackend: 'zipformer-en',
      liveAsrDefaultMigrated: true
    }
    getStore().set('appSettings', settings)
  }
  const panelStates = normalizePanelStates(settings.panelStates)
  const resolved = resolveWorkspaceLayout(settings)
  if (resolved.invalidReason) {
    console.warn('[settings] Workspace layout invalid; restoring default', {
      reason: resolved.invalidReason
    })
  }
  const next: AppSettings = {
    ...settings,
    panelStates,
    ...(settings.scriptureFollowAlongMode !== undefined
      ? {
          scriptureFollowAlongMode: normalizeScriptureFollowAlongMode(
            settings.scriptureFollowAlongMode
          )
        }
      : {}),
    ...(settings.voiceNavigationCuesEnabled !== undefined
      ? { voiceNavigationCuesEnabled: settings.voiceNavigationCuesEnabled === true }
      : {}),
    ...(settings.inferenceDevicePreference !== undefined
      ? {
          inferenceDevicePreference: normalizeInferenceDevicePreference(
            settings.inferenceDevicePreference
          )
        }
      : {}),
    ...(settings.customHotwords !== undefined
      ? { customHotwords: normalizeCustomHotwordsSetting(settings.customHotwords) }
      : {}),
    ...(settings.outputAspectRatio !== undefined
      ? { outputAspectRatio: normalizeOutputAspectRatio(settings.outputAspectRatio) }
      : {}),
    ...(resolved.layout ? { workspaceLayout: resolved.layout } : {})
  }
  const hasAsrKeys =
    settings.performanceMode !== undefined ||
    settings.liveTranscriptionBackend !== undefined ||
    settings.spokenLanguage !== undefined
  const asrMigrated = hasAsrKeys ? migrateLegacyAsrSettings(next) : null
  const finalSettings: AppSettings = asrMigrated
    ? {
        ...next,
        performanceMode: asrMigrated.performanceMode,
        spokenLanguage: asrMigrated.spokenLanguage,
        asrTierMigrated: asrMigrated.asrTierMigrated
      }
    : next
  // Preserve the previous implicit preference once, then let speech mode change independently.
  const migratePolish = asrMigrated && settings.transcriptDisplayPolish === undefined
  if (migratePolish) {
    finalSettings.transcriptDisplayPolish =
      finalSettings.performanceMode === 'high' || finalSettings.performanceMode === 'ultra'
  }
  // Persist one-shot migrate / corrupt repair so disk matches what callers receive.
  if ((resolved.persist && resolved.layout) || asrMigrated?.didMigrate || migratePolish) {
    getStore().set('appSettings', finalSettings)
  }
  return finalSettings
}

export type AppSettingsUpdate = Partial<AppSettings> &
  Record<string, unknown> & {
    /**
     * Keys to remove from the stored blob. Prefer this over `undefined` values —
     * Electron IPC structured-clone drops undefined own properties.
     */
    clearKeys?: string[]
  }

export function updateAppSettings(settings: AppSettingsUpdate): void {
  const { clearKeys, ...patch } = settings
  const currentSettings = getAppSettings()
  const nextWorkspace = ((): WorkspaceLayoutSnapshot | undefined => {
    if (patch.workspaceLayout === undefined) {
      return currentSettings.workspaceLayout
    }
    const incoming = normalizeWorkspaceLayoutSnapshot(patch.workspaceLayout)
    if (!incoming) {
      // Reject invalid writes — keep current valid snapshot rather than wiping.
      return normalizeWorkspaceLayoutSnapshot(currentSettings.workspaceLayout) ?? undefined
    }
    const current = normalizeWorkspaceLayoutSnapshot(currentSettings.workspaceLayout)
    // Stale IPC: ignore older snapshots so reset/restore wins over in-flight drag persists.
    if (current && incoming.updatedAt < current.updatedAt) {
      return current
    }
    return incoming
  })()

  const rawAspectRatio =
    patch.outputAspectRatio !== undefined
      ? patch.outputAspectRatio
      : currentSettings.outputAspectRatio
  const next: Record<string, unknown> = {
    ...currentSettings,
    ...patch,
    ...(patch.scriptureFollowAlongMode !== undefined
      ? {
          scriptureFollowAlongMode: normalizeScriptureFollowAlongMode(
            patch.scriptureFollowAlongMode
          )
        }
      : {}),
    ...(patch.voiceNavigationCuesEnabled !== undefined
      ? { voiceNavigationCuesEnabled: patch.voiceNavigationCuesEnabled === true }
      : {}),
    ...(patch.inferenceDevicePreference !== undefined
      ? {
          inferenceDevicePreference: normalizeInferenceDevicePreference(
            patch.inferenceDevicePreference
          )
        }
      : {}),
    ...(patch.customHotwords !== undefined
      ? { customHotwords: normalizeCustomHotwordsSetting(patch.customHotwords) }
      : {}),
    ...(rawAspectRatio !== undefined
      ? { outputAspectRatio: normalizeOutputAspectRatio(rawAspectRatio) }
      : {}),
    panelStates: patch.panelStates
      ? mergePanelStates(normalizePanelStates(currentSettings.panelStates), patch.panelStates)
      : normalizePanelStates(currentSettings.panelStates),
    ...(nextWorkspace ? { workspaceLayout: nextWorkspace } : {})
  }
  for (const key of Object.keys(patch)) {
    if (patch[key] === undefined) {
      delete next[key]
    }
  }
  if (clearKeys?.length) {
    for (const key of clearKeys) {
      delete next[key]
    }
  }
  delete next.clearKeys
  getStore().set('appSettings', next as unknown as AppSettings)
}

export function restoreAppSettings(settings: AppSettings): void {
  const resolved = resolveWorkspaceLayout(settings)
  const hasAsrKeys =
    settings.performanceMode !== undefined ||
    settings.liveTranscriptionBackend !== undefined ||
    settings.spokenLanguage !== undefined
  const asrMigrated = hasAsrKeys ? migrateLegacyAsrSettings(settings) : null
  getStore().set('appSettings', {
    ...settings,
    ...(asrMigrated
      ? {
          performanceMode: asrMigrated.performanceMode,
          spokenLanguage: asrMigrated.spokenLanguage,
          asrTierMigrated: asrMigrated.asrTierMigrated
        }
      : {}),
    ...(settings.outputAspectRatio !== undefined
      ? { outputAspectRatio: normalizeOutputAspectRatio(settings.outputAspectRatio) }
      : {}),
    panelStates: normalizePanelStates(settings.panelStates),
    ...(resolved.layout ? { workspaceLayout: resolved.layout } : {})
  })
}

export function resetStore(): void {
  _store = null
}
