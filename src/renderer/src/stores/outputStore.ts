import { create } from 'zustand'
import type { OutputMode } from '../../../shared/types'

export interface OutputState {
  // Single canonical mode — replaces separate isBlackout/isLogoOnly booleans
  outputMode: OutputMode
  liveOutputText: string
  isNdiConnected: boolean

  // Derived boolean getters (backward-compatible read access)
  readonly isBlackout: boolean
  readonly isLogoOnly: boolean
  readonly isClear: boolean

  // Setters — each enforces mutual exclusivity via outputMode
  setOutputMode: (mode: OutputMode) => void
  setBlackout: (active: boolean) => void
  setLogoOnly: (active: boolean) => void
  setClear: () => void
  setLiveOutputText: (text: string) => void
  setNdiConnected: (connected: boolean) => void
}

export const useOutputStore = create<OutputState>((set, get) => ({
  outputMode: 'live',
  liveOutputText: '',
  isNdiConnected: true,

  // Derived — compute from outputMode each access
  get isBlackout() {
    return get().outputMode === 'blackout'
  },
  get isLogoOnly() {
    return get().outputMode === 'logo'
  },
  get isClear() {
    return get().outputMode === 'clear'
  },

  // Canonical setter — used internally and by advanced callers
  setOutputMode: (mode) => set({ outputMode: mode }),

  // Named convenience toggles (toggle back to 'live' if already active)
  setBlackout: (active) => set({ outputMode: active ? 'blackout' : 'live' }),

  setLogoOnly: (active) => set({ outputMode: active ? 'logo' : 'live' }),

  // Clear: wipe live text AND set mode to 'clear'
  setClear: () => set({ outputMode: 'clear', liveOutputText: '' }),

  setLiveOutputText: (liveOutputText) =>
    set((state) => ({
      liveOutputText,
      // Pushing new text returns to live mode (clears any active overlay mode)
      outputMode:
        state.outputMode === 'live' || state.outputMode === 'clear' ? 'live' : state.outputMode
    })),

  setNdiConnected: (isNdiConnected) => set({ isNdiConnected })
}))
