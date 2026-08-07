import Store from 'electron-store'
import { AppSettings, WindowState } from '../shared/types'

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
          panelStates: {
            leftCollapsed: false,
            topCenterCollapsed: false,
            bottomCollapsed: false
          },
          selectedTab: 'buttons',
          scriptureVerseLayout: 'per-verse',
          recentProjects: [],
          startupBehavior: 'dashboard',
          performanceMode: 'balanced',
          churchLogoPath: '',
          defaultPresentationFont: 'sans',
          shortcuts: {
            nextSlide: 'ArrowRight',
            prevSlide: 'ArrowLeft',
            goLive: 'Space',
            blackout: 'Ctrl+B',
            logo: 'Ctrl+L',
            clear: 'Escape',
            save: 'Ctrl+S',
            search: 'Ctrl+F'
          }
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
  return getStore().get('appSettings')
}

export function updateAppSettings(settings: Partial<AppSettings>): void {
  const currentSettings = getAppSettings()
  getStore().set('appSettings', {
    ...currentSettings,
    ...settings
  })
}

export function restoreAppSettings(settings: AppSettings): void {
  getStore().set('appSettings', settings)
}

export function resetStore(): void {
  _store = null
}
