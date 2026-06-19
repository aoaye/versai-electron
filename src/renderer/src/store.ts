import { create } from 'zustand'

interface UIState {
  isReady: boolean
  theme: 'dark' | 'light' | 'system'
  setReady: (ready: boolean) => void
  setTheme: (theme: 'dark' | 'light' | 'system') => void
}

export const useUIStore = create<UIState>((set) => ({
  isReady: false,
  theme: 'system',
  setReady: (ready) => set({ isReady: ready }),
  setTheme: (theme) => set({ theme })
}))
