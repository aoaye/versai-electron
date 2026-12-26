import { create } from 'zustand'
import type { DisplayContentType } from '../../../shared/displayTemplates'
import type { StageSelectorContext } from '../../../shared/stageProfiles'
import type {
  OpenOutputWindowsState,
  OutputMode,
  ProjectItem,
  ProjectSlide,
  StageNotice
} from '../../../shared/types'
import { recordOutputModeChange } from '../live/serviceEventInstrumentation'

import type { PresentationLiveSnapshot } from '../../../shared/presentationSource'

export interface ClearedLiveSnapshot {
  liveSlides: ProjectSlide[]
  liveSlideId: string
  lyricStep: number
  liveOutputText: string
  liveTakenFrom: PresentationLiveSnapshot | null
  liveId: string
  label: string
  clearedAtMs: number
}

export interface FrozenOutputSnapshot {
  publicLayersOnly?: boolean
  liveTakenFrom?: PresentationLiveSnapshot | null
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
  publicLayersActive: boolean
  testUntil?: number
  // Single canonical mode
  outputMode: OutputMode
  // Plain state booleans — kept in sync by setters (Zustand getters don't survive shallow merge)
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  isFrozen: boolean
  frozenSnapshot: FrozenOutputSnapshot | null
  lastClearedLive: ClearedLiveSnapshot | null
  liveOutputText: string
  stageNotice: StageNotice | null
  isNdiConnected: boolean
  openOutputWindows: OpenOutputWindowsState

  // Setters — each updates outputMode + all derived booleans atomically
  setOutputMode: (mode: OutputMode) => void
  setBlackout: (active: boolean) => void
  setLogoOnly: (active: boolean) => void
  setClear: () => void
  setFrozen: (active: boolean, snapshot?: FrozenOutputSnapshot | null) => void
  setLastClearedLive: (snapshot: ClearedLiveSnapshot | null) => void
  setLiveOutputText: (text: string) => void
  showStageNotice: (
    text: string,
    options?: { tone?: 'info' | 'warning'; durationMs?: number }
  ) => void
  clearStageNotice: () => void
  setNdiConnected: (connected: boolean) => void
  setOpenOutputWindows: (windows: OpenOutputWindowsState) => void
}

let stageNoticeTimer: ReturnType<typeof setTimeout> | null = null

export const useOutputStore = create<OutputState>((set, get) => ({
  publicLayersActive: false,
  outputMode: 'live',
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  isFrozen: false,
  frozenSnapshot: null,
  lastClearedLive: null,
  liveOutputText: '',
  stageNotice: null,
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

  setLastClearedLive: (lastClearedLive) => {
    set({ lastClearedLive })
  },

  setLiveOutputText: (liveOutputText) => {
    const previousMode = get().outputMode
    const returningToLive = previousMode === 'clear'
    set({
      liveOutputText,
      outputMode: returningToLive ? 'live' : previousMode,
      isBlackout: previousMode === 'blackout',
      isLogoOnly: previousMode === 'logo',
      isClear: returningToLive ? false : get().isClear,
      ...(liveOutputText.trim().length > 0 ? { lastClearedLive: null } : {})
    })
    if (returningToLive) {
      recordOutputModeChange({
        action: 'output-mode',
        mode: 'live',
        previousMode: 'clear'
      })
    }
  },

  showStageNotice: (text, options) => {
    if (stageNoticeTimer) {
      clearTimeout(stageNoticeTimer)
      stageNoticeTimer = null
    }
    const notice: StageNotice = { text, tone: options?.tone ?? 'info' }
    set({ stageNotice: notice })
    const durationMs = options?.durationMs ?? 6000
    if (durationMs > 0) {
      stageNoticeTimer = setTimeout(() => {
        stageNoticeTimer = null
        set({ stageNotice: null })
      }, durationMs)
      stageNoticeTimer.unref?.()
    }
  },

  clearStageNotice: () => {
    if (stageNoticeTimer) {
      clearTimeout(stageNoticeTimer)
      stageNoticeTimer = null
    }
    set({ stageNotice: null })
  },

  setNdiConnected: (isNdiConnected) => set({ isNdiConnected }),
  setOpenOutputWindows: (openOutputWindows) => set({ openOutputWindows })
}))
