import { create } from 'zustand'
import {
  PanelStates,
  ProjectMetadata,
  AppSettings,
  KeyboardShortcuts,
  ServiceTemplate,
  OutputProfile
} from '../../../shared/types'
import { mergeWithDefaults } from '../../../shared/keyboardShortcuts'
import { normalizeOutputLayout } from '../utils/normalizeOutputLayout'

export interface SettingsState {
  theme: 'dark' | 'light' | 'system'
  language: string
  autoUpdate: boolean
  panelStates: PanelStates
  selectedTab: string
  recentProjects: ProjectMetadata[]
  startupBehavior: 'dashboard' | 'last-project' | 'new-project'
  shortcuts?: KeyboardShortcuts
  defaultLocation?: string
  customTemplates: ServiceTemplate[]
  defaultTransition: 'cut' | 'fade' | 'dissolve'
  defaultTransitionDuration: number
  performanceMode: 'quality' | 'balanced' | 'low-power'
  bibleVersionDisplay: 'id' | 'name'
  scriptureFont: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  scriptureLayout: 'fullscreen' | 'lower-third'
  scriptureBackground: 'theme' | 'black' | 'green' | 'custom'
  scriptureBackgroundCustomColor: string
  scriptureVerseLayout: 'per-verse' | 'continuous'
  churchLogoPath: string
  defaultPresentationFont: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  outputs?: Record<'audience' | 'stage' | 'stream', OutputProfile>

  setTheme: (theme: 'dark' | 'light' | 'system') => void
  setLanguage: (language: string) => void
  setAutoUpdate: (autoUpdate: boolean) => void
  loadSettings: () => Promise<void>
  updateSettings: (settings: Partial<AppSettings>) => Promise<void>
  updatePanelStates: (states: Partial<PanelStates>) => Promise<void>
  addRecentProject: (project: ProjectMetadata) => Promise<void>
  clearRecentProjects: () => Promise<void>
}

function normalizeOutputs(
  loaded: AppSettings['outputs'] | undefined,
  fallback: Record<'audience' | 'stage' | 'stream', OutputProfile>
): Record<'audience' | 'stage' | 'stream', OutputProfile> {
  const merge = (id: 'audience' | 'stage' | 'stream', profile?: OutputProfile): OutputProfile => ({
    ...fallback[id],
    ...profile,
    id,
    layout: normalizeOutputLayout(profile?.layout ?? fallback[id].layout),
    // Audience defaults on for VideoSAM-like first-run; stage/stream stay opt-in
    enabled: profile?.enabled ?? id === 'audience'
  })

  return {
    audience: merge('audience', loaded?.audience),
    stage: merge('stage', loaded?.stage),
    stream: merge('stream', loaded?.stream)
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  theme: 'system',
  language: 'en',
  autoUpdate: false,
  panelStates: {
    leftCollapsed: false,
    topCenterCollapsed: false,
    bottomCollapsed: false
  },
  selectedTab: 'buttons',
  recentProjects: [],
  startupBehavior: 'dashboard',
  defaultLocation: '',
  customTemplates: [],
  defaultTransition: 'fade',
  defaultTransitionDuration: 300,
  performanceMode: 'balanced',
  bibleVersionDisplay: 'id',
  scriptureFont: 'sans',
  scriptureLayout: 'fullscreen',
  scriptureBackground: 'theme',
  scriptureBackgroundCustomColor: '#1e293b',
  scriptureVerseLayout: 'per-verse',
  churchLogoPath: '',
  defaultPresentationFont: 'sans',
  outputs: {
    audience: {
      id: 'audience',
      enabled: true,
      layout: 'full',
      backgroundMode: 'theme'
    },
    stage: {
      id: 'stage',
      enabled: false,
      layout: 'full',
      backgroundMode: 'black'
    },
    stream: {
      id: 'stream',
      enabled: false,
      layout: 'lower-third',
      backgroundMode: 'black'
    }
  },
  setTheme: (theme) => set({ theme }),
  setLanguage: (language) => set({ language }),
  setAutoUpdate: (autoUpdate) => set({ autoUpdate }),

  loadSettings: async () => {
    const res = await window.api.settings.get()
    if (res.success && res.data) {
      set({
        theme: res.data.theme,
        language: res.data.language,
        autoUpdate: res.data.autoUpdate,
        panelStates: res.data.panelStates || {
          leftCollapsed: false,
          topCenterCollapsed: false,
          bottomCollapsed: false
        },
        selectedTab: res.data.selectedTab || 'buttons',
        recentProjects: res.data.recentProjects || [],
        startupBehavior: res.data.startupBehavior || 'dashboard',
        defaultLocation: res.data.defaultLocation || '',
        customTemplates: res.data.customTemplates || [],
        defaultTransition: res.data.defaultTransition || 'fade',
        defaultTransitionDuration:
          res.data.defaultTransitionDuration !== undefined
            ? res.data.defaultTransitionDuration
            : 300,
        performanceMode: res.data.performanceMode || 'balanced',
        bibleVersionDisplay: res.data.bibleVersionDisplay || 'id',
        scriptureFont: res.data.scriptureFont || 'sans',
        scriptureLayout: res.data.scriptureLayout || 'fullscreen',
        scriptureBackground: res.data.scriptureBackground || 'theme',
        scriptureBackgroundCustomColor: res.data.scriptureBackgroundCustomColor || '#1e293b',
        scriptureVerseLayout: res.data.scriptureVerseLayout || 'per-verse',
        churchLogoPath: res.data.churchLogoPath || '',
        defaultPresentationFont: res.data.defaultPresentationFont || 'sans',
        outputs: normalizeOutputs(
          res.data.outputs,
          get().outputs || {
            audience: {
              id: 'audience',
              enabled: true,
              layout: 'full',
              backgroundMode: 'theme'
            },
            stage: {
              id: 'stage',
              enabled: false,
              layout: 'full',
              backgroundMode: 'black'
            },
            stream: {
              id: 'stream',
              enabled: false,
              layout: 'lower-third',
              backgroundMode: 'black'
            }
          }
        ),
        shortcuts: mergeWithDefaults(res.data.shortcuts)
      })
    }
  },

  updateSettings: async (settings) => {
    if (settings.shortcuts) {
      const merged = mergeWithDefaults({ ...get().shortcuts, ...settings.shortcuts })
      set({ ...settings, shortcuts: merged })
      await window.api.settings.update({ ...settings, shortcuts: merged })
      return
    }
    set(settings)
    await window.api.settings.update(settings)
  },

  updatePanelStates: async (states) => {
    const current = get().panelStates
    const updated = { ...current, ...states }
    set({ panelStates: updated })
    await window.api.settings.update({ panelStates: updated })
  },

  addRecentProject: async (project) => {
    const current = get().recentProjects
    // Remove if already exists by path to avoid duplicates
    const filtered = current.filter((p) => p.path.toLowerCase() !== project.path.toLowerCase())
    const updated = [project, ...filtered].slice(0, 10) // Limit to 10 recent
    set({ recentProjects: updated })
    await window.api.settings.update({ recentProjects: updated })
  },

  clearRecentProjects: async () => {
    set({ recentProjects: [] })
    await window.api.settings.update({ recentProjects: [] })
  }
}))
