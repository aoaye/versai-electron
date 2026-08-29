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

export function updateAppSettings(settings: Partial<AppSettings>): void {
  const currentSettings = getAppSettings()
  getStore().set('appSettings', {
    ...currentSettings,
    ...settings,
    panelStates: settings.panelStates
      ? mergePanelStates(normalizePanelStates(currentSettings.panelStates), settings.panelStates)
      : normalizePanelStates(currentSettings.panelStates)
  })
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
