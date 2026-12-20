import { create } from 'zustand'
import type { DisplayContentType } from '../../../shared/displayTemplates'
import type { StageSelectorContext } from '../../../shared/stageProfiles'
import type {
  OpenOutputWindowsState,
  OutputMode,
  ProjectItem,
  ProjectSlide
} from '../../../shared/types'
import { recordOutputModeChange } from '../live/serviceEventInstrumentation'

export interface FrozenOutputSnapshot {
  liveSlides: ProjectSlide[]
  liveSlideId: string
  liveOutputText: string
  liveBackgroundMedia: string
  previewMediaAtFreeze?: string
  liveItem?: ProjectItem
  liveId: string
  liveContentType?: DisplayContentType
  itemNotes: string | null
  slideNotes: string | null
  lyricTracking: StageSelectorContext['lyricTracking']
  songStructure: StageSelectorContext['songStructure']
  suggestedSlideId: StageSelectorContext['suggestedSlideId']
  itemDisplayKey: StageSelectorContext['itemDisplayKey']
}

export interface OutputState {
  testUntil?: number
  // Single canonical mode
  outputMode: OutputMode
  // Plain state booleans — kept in sync by setters (Zustand getters don't survive shallow merge)
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  isFrozen: boolean
  frozenSnapshot: FrozenOutputSnapshot | null
  liveOutputText: string
  isNdiConnected: boolean
  openOutputWindows: OpenOutputWindowsState

  // Setters — each updates outputMode + all derived booleans atomically
  setOutputMode: (mode: OutputMode) => void
  setBlackout: (active: boolean) => void
  setLogoOnly: (active: boolean) => void
  setClear: () => void
  setFrozen: (active: boolean, snapshot?: FrozenOutputSnapshot | null) => void
  setLiveOutputText: (text: string) => void
  setNdiConnected: (connected: boolean) => void
  setOpenOutputWindows: (windows: OpenOutputWindowsState) => void
}

export const useOutputStore = create<OutputState>((set, get) => ({
  outputMode: 'live',
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  isFrozen: false,
  frozenSnapshot: null,
  liveOutputText: '',
  isNdiConnected: false,
  openOutputWindows: { audience: false, stage: false, stream: false },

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

  setFrozen: (active, snapshot) => {
    set({
      isFrozen: active,
      frozenSnapshot: active ? (snapshot ?? get().frozenSnapshot) : null
    })
  },

  setLiveOutputText: (liveOutputText) => {
    const previousMode = get().outputMode
    const returningToLive = previousMode === 'clear'
    set({
      liveOutputText,
      outputMode: returningToLive ? 'live' : previousMode,
      isBlackout: previousMode === 'blackout',
      isLogoOnly: previousMode === 'logo',
      isClear: returningToLive ? false : get().isClear
    })
    if (returningToLive) {
      recordOutputModeChange({
        action: 'output-mode',
        mode: 'live',
        previousMode: 'clear'
      })
    }
  },

  setNdiConnected: (isNdiConnected) => set({ isNdiConnected }),
  setOpenOutputWindows: (openOutputWindows) => set({ openOutputWindows })
}))
