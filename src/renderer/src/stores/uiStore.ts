import { create } from 'zustand'

export interface UIState {
  isReady: boolean
  setReady: (ready: boolean) => void
}

export const useUIStore = create<UIState>((set) => ({
  isReady: false,
  setReady: (ready) => set({ isReady: ready })
}))
