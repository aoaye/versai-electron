import { create } from 'zustand'

export interface SettingsState {
  theme: 'dark' | 'light' | 'system'
  language: string
  autoUpdate: boolean
  setTheme: (theme: 'dark' | 'light' | 'system') => void
  setLanguage: (language: string) => void
  setAutoUpdate: (autoUpdate: boolean) => void
  loadSettings: () => Promise<void>
  updateSettings: (
    settings: Partial<{
      theme: 'dark' | 'light' | 'system'
      language: string
      autoUpdate: boolean
    }>
  ) => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set) => ({
  theme: 'system',
  language: 'en',
  autoUpdate: false,
  setTheme: (theme) => set({ theme }),
  setLanguage: (language) => set({ language }),
  setAutoUpdate: (autoUpdate) => set({ autoUpdate }),
  loadSettings: async () => {
    const res = await window.api.settings.get()
    if (res.success && res.data) {
      set({
        theme: res.data.theme,
        language: res.data.language,
        autoUpdate: res.data.autoUpdate
      })
    }
  },
  updateSettings: async (settings) => {
    set(settings)
    await window.api.settings.update(settings)
  }
}))
