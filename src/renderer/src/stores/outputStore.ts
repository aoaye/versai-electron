import { create } from 'zustand'
import type { OutputMode } from '../../../shared/types'
import { recordOutputModeChange } from '../live/serviceEventInstrumentation'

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

export const useOutputStore = create<OutputState>((set, get) => ({
  outputMode: 'live',
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  liveOutputText: '',
  isNdiConnected: false,

  // Canonical setter — syncs all derived booleans
  setOutputMode: (mode) => {
    const previousMode = get().outputMode
    set({
      outputMode: mode,
      isBlackout: mode === 'blackout',
      isLogoOnly: mode === 'logo',
      isClear: mode === 'clear'
    })
    if (previousMode !== mode) {
      recordOutputModeChange({
        action: 'output-mode',
        mode,
        previousMode
      })
    }
  },

  // Toggle helpers — mutually exclusive by design
  setBlackout: (active) => {
    const previousMode = get().outputMode
    const mode = active ? 'blackout' : 'live'
    set({
      outputMode: mode,
      isBlackout: active,
      isLogoOnly: false,
      isClear: false
    })
    if (previousMode !== mode) {
      recordOutputModeChange({
        action: 'blackout',
        mode,
        previousMode
      })
    }
  },

  setLogoOnly: (active) => {
    const previousMode = get().outputMode
    const mode = active ? 'logo' : 'live'
    set({
      outputMode: mode,
      isBlackout: false,
      isLogoOnly: active,
      isClear: false
    })
    if (previousMode !== mode) {
      recordOutputModeChange({
        action: 'logo',
        mode,
        previousMode
      })
    }
  },

  // Clear: wipes live text AND sets mode (live display only)
  setClear: () => {
    const previousMode = get().outputMode
    set({
      outputMode: 'clear',
      isBlackout: false,
      isLogoOnly: false,
      isClear: true,
      liveOutputText: ''
    })
    if (previousMode !== 'clear') {
      recordOutputModeChange({
        action: 'clear',
        mode: 'clear',
        previousMode
      })
    }
  },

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
