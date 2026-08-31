import Store from 'electron-store'
import { AppSettings, WindowState } from '../shared/types'
import { DEFAULT_SHORTCUTS } from '../shared/keyboardShortcuts'
import { DEFAULT_PANEL_STATES, mergePanelStates, normalizePanelStates } from '../shared/panelStates'

let _store: Store<{ windowState: WindowState; appSettings: AppSettings }> | null = null

function getStore(): Store<{ windowState: WindowState; appSettings: AppSettings }> {
  if (!_store) {
    _store = new Store<{ windowState: WindowState; appSettings: AppSettings }>({
      name: 'window-state',
      defaults: {
        windowState: {
          width: 1024,
          height: 768
        },
        appSettings: {
          theme: 'system',
          language: 'en',
          autoUpdate: false,
          panelStates: DEFAULT_PANEL_STATES,
          selectedTab: 'buttons',
          scriptureVerseLayout: 'per-verse',
          scriptureViewerColumns: 1,
          scriptureBrowseMode: 'chapter',
          recentProjects: [],
          startupBehavior: 'dashboard',
          performanceMode: 'balanced',
          churchLogoPath: '',
          defaultPresentationFont: 'sans',
          audioCaptureEnabled: false,
          audioInputDeviceId: '',
          audioProcessingEnabled: true,
          audioVadEnabled: true,
          audioVadSensitivity: 0.35,
          liveTranscriptVisible: true,
          liveTranscriptionBackend: 'moonshine-base',
          leftPanelOrder: ['service-flow', 'library-browser', 'live-transcript'],
          leftPanelCollapsed: {
            'service-flow': false,
            'library-browser': false,
            'live-transcript': true
          },
          recordingEnabledDefault: false,
          recordingRetentionDays: 30,
          recordingMaxGb: 10,
          desiredEmbeddingTier: 'fast',
          automationLevel: 'suggestions_only',
          liveSuggestionDiagnosticsEnabled: false,
          lyricTrackingDiagnosticsEnabled: false,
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
  const settings = getStore().get('appSettings')
  return {
    ...settings,
    panelStates: normalizePanelStates(settings.panelStates)
  }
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
  const next: Record<string, unknown> = {
    ...currentSettings,
    ...patch,
    panelStates: patch.panelStates
      ? mergePanelStates(normalizePanelStates(currentSettings.panelStates), patch.panelStates)
      : normalizePanelStates(currentSettings.panelStates)
  }
  // Omit keys explicitly set to undefined (in-process callers).
  for (const key of Object.keys(patch)) {
    if (patch[key] === undefined) {
      delete next[key]
    }
  }
  // IPC-safe clearance: clearKeys survives structured-clone (unlike undefined).
  if (clearKeys?.length) {
    for (const key of clearKeys) {
      delete next[key]
    }
  }
  // Never persist the control field itself.
  delete next.clearKeys
  getStore().set('appSettings', next as unknown as AppSettings)
}

export function restoreAppSettings(settings: AppSettings): void {
  getStore().set('appSettings', {
    ...settings,
    panelStates: normalizePanelStates(settings.panelStates)
  })
}

export function resetStore(): void {
  _store = null
}
