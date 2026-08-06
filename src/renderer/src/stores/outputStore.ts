import { create } from 'zustand'
import type { OutputMode } from '../../../shared/types'

export interface OutputState {
  // Single canonical mode
  outputMode: OutputMode
  // Plain state booleans — kept in sync by setters (Zustand getters don't survive shallow merge)
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  liveOutputText: string
  isNdiConnected: boolean

  // Setters — each updates outputMode + all derived booleans atomically
  setOutputMode: (mode: OutputMode) => void
  setBlackout: (active: boolean) => void
  setLogoOnly: (active: boolean) => void
  setClear: () => void
  setLiveOutputText: (text: string) => void
  setNdiConnected: (connected: boolean) => void
}

export const useOutputStore = create<OutputState>((set) => ({
  outputMode: 'live',
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  liveOutputText: '',
  isNdiConnected: false,

  // Canonical setter — syncs all derived booleans
  setOutputMode: (mode) =>
    set({
      outputMode: mode,
      isBlackout: mode === 'blackout',
      isLogoOnly: mode === 'logo',
      isClear: mode === 'clear'
    }),

  // Toggle helpers — mutually exclusive by design
  setBlackout: (active) =>
    set({
      outputMode: active ? 'blackout' : 'live',
      isBlackout: active,
      isLogoOnly: false,
      isClear: false
    }),

  setLogoOnly: (active) =>
    set({
      outputMode: active ? 'logo' : 'live',
      isBlackout: false,
      isLogoOnly: active,
      isClear: false
    }),

  // Clear: wipes live text AND sets mode (live display only)
  setClear: () =>
    set({
      outputMode: 'clear',
      isBlackout: false,
      isLogoOnly: false,
      isClear: true,
      liveOutputText: ''
    }),

  setLiveOutputText: (liveOutputText) =>
    set((state) => {
      // Returning from clear to live when new text is pushed
      const returningToLive = state.outputMode === 'clear'
      return {
        liveOutputText,
        outputMode: returningToLive ? 'live' : state.outputMode,
        isBlackout: state.outputMode === 'blackout',
        isLogoOnly: state.outputMode === 'logo',
        isClear: returningToLive ? false : state.isClear
      }
    }),

  setNdiConnected: (isNdiConnected) => set({ isNdiConnected })
}))
