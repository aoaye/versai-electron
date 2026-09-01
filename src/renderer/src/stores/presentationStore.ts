import { create } from 'zustand'
import { ProjectSlide } from '../../../shared/types'
import type {
  PresentationLiveSnapshot,
  PresentationPreviewSource
} from '../../../shared/presentationSource'
import { useServiceFlowStore } from './serviceFlowStore'
import { useMediaStore } from './mediaStore'
import { useOutputStore } from './outputStore'
import { selectPreviewSlides } from './previewSlides'
import { syncLiveOutputText } from '../live/liveOutputSync'
import { startPerfTimer } from '../boot/perfMetrics'
import { logPerfMs } from '../diagnostics/log'
import { recordLiveSlideChange, recordLiveTransition } from '../live/serviceEventInstrumentation'

function resolvePreviewSlides(state: { transientPreviewSlides: ProjectSlide[] }): ProjectSlide[] {
  const { activeId, slidesByItemId } = useServiceFlowStore.getState()
  return selectPreviewSlides(state.transientPreviewSlides, activeId, slidesByItemId)
}

export interface PresentationState {
  /** Library-only transient deck; agenda content lives in serviceFlowStore.slidesByItemId */
  transientPreviewSlides: ProjectSlide[]
  activeSlideId: string
  liveSlides: ProjectSlide[]
  liveSlideId: string
  previewSource: PresentationPreviewSource | null
  liveTakenFrom: PresentationLiveSnapshot | null
  countdownDuration: number
  countdownTimeLeft: number
  isTimerActive: boolean
  countdownIntervalId?: ReturnType<typeof setInterval> | null
  autoAdvanceTimeoutId?: ReturnType<typeof setTimeout> | null
  loop: boolean
  setTransientPreviewSlides: (slides: ProjectSlide[]) => void
  clearTransientPreviewSlides: () => void
  setActiveSlideId: (id: string) => void
  setLiveSlides: (slides: ProjectSlide[]) => void
  setLiveSlideId: (id: string) => void
  setLoop: (loop: boolean) => void
  setPreviewSource: (source: PresentationPreviewSource | null) => void
  clearPreviewSource: () => void
  recordLiveTake: () => void
  goLive: () => void
  nextSlide: () => void
  prevSlide: () => void
  nextPreviewSlide: () => void
  prevPreviewSlide: () => void
  startTimer: (duration?: number) => void
  stopTimer: () => void
  resetTimer: () => void
  setupAutoAdvance: () => void
}

export const usePresentationStore = create<PresentationState>((set, get) => ({
  transientPreviewSlides: [],
  activeSlideId: '',
  liveSlides: [],
  liveSlideId: '',
  previewSource: null,
  liveTakenFrom: null,
  countdownDuration: 300,
  countdownTimeLeft: 300,
  isTimerActive: false,
  countdownIntervalId: null,
  autoAdvanceTimeoutId: null,
  loop: true,
  setTransientPreviewSlides: (transientPreviewSlides) => {
    const current = get().transientPreviewSlides
    if (current === transientPreviewSlides) return
    if (current.length === 0 && transientPreviewSlides.length === 0) return
    set({ transientPreviewSlides })
  },
  clearTransientPreviewSlides: () => {
    if (get().transientPreviewSlides.length === 0) return
    set({ transientPreviewSlides: [] })
  },
  setActiveSlideId: (activeSlideId) => {
    if (get().activeSlideId === activeSlideId) return
    set({ activeSlideId })
  },
  setLiveSlides: (liveSlides) => {
    set({ liveSlides })
    get().setupAutoAdvance()
  },
  setLiveSlideId: (liveSlideId) => {
    set({ liveSlideId })
    get().setupAutoAdvance()
  },
  setLoop: (loop) => set({ loop }),
  setPreviewSource: (previewSource) => set({ previewSource }),
  clearPreviewSource: () => set({ previewSource: null }),
  recordLiveTake: () => {
    const { previewSource } = get()
    set({
      liveTakenFrom: {
        takenFrom: previewSource,
        takenAt: Date.now()
      }
    })
  },
  goLive: () => {
    const timer = startPerfTimer()
    const previewSlides = resolvePreviewSlides(get())
    const { activeSlideId } = get()
    const activePreviewText = previewSlides.find((slide) => slide.id === activeSlideId)?.text || ''
    const previousLiveId = useServiceFlowStore.getState().liveId
    const activeServiceId = useServiceFlowStore.getState().activeId
    set({
      liveSlides: previewSlides,
      liveSlideId: activeSlideId
    })
    syncLiveOutputText(activePreviewText)
    if (activeServiceId) {
      useServiceFlowStore.getState().setLiveId(activeServiceId)
    } else {
      // Transient library go-live: clear stale agenda liveId so payloads use
      // slide.generatedContentType instead of a previous item's matrix row.
      useServiceFlowStore.getState().setLiveId('')
    }
    useMediaStore.getState().goLiveBackgroundMedia()
    get().setupAutoAdvance()
    get().recordLiveTake()
    logPerfMs('slide_transition_ms', timer.end(), { action: 'goLive', slideId: activeSlideId })
    recordLiveTransition({
      action: 'take',
      previousLiveId,
      nextLiveId: activeServiceId || previousLiveId,
      nextSlides: previewSlides,
      nextSlideId: activeSlideId
    })
  },
  nextSlide: () => {
    const { liveSlides, liveSlideId, loop } = get()
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex !== -1) {
      if (currentIndex === liveSlides.length - 1 && !loop) {
        const { autoAdvanceTimeoutId } = get()
        if (autoAdvanceTimeoutId) {
          clearTimeout(autoAdvanceTimeoutId)
          set({ autoAdvanceTimeoutId: null })
        }
        return
      }
      const timer = startPerfTimer()
      const nextIndex = (currentIndex + 1) % liveSlides.length
      const nextSlide = liveSlides[nextIndex]
      set({ liveSlideId: nextSlide.id })
      syncLiveOutputText(nextSlide.text)
      get().setupAutoAdvance()
      logPerfMs('slide_transition_ms', timer.end(), { action: 'nextSlide', slideId: nextSlide.id })
      recordLiveSlideChange({
        action: 'next',
        liveId: useServiceFlowStore.getState().liveId,
        slide: nextSlide
      })
    }
  },
  prevSlide: () => {
    const { liveSlides, liveSlideId, loop } = get()
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex !== -1) {
      if (currentIndex === 0 && !loop) {
        return
      }
      const prevIndex = (currentIndex - 1 + liveSlides.length) % liveSlides.length
      const prevSlide = liveSlides[prevIndex]
      set({ liveSlideId: prevSlide.id })
      syncLiveOutputText(prevSlide.text)
      get().setupAutoAdvance()
      recordLiveSlideChange({
        action: 'previous',
        liveId: useServiceFlowStore.getState().liveId,
        slide: prevSlide
      })
    }
  },
  nextPreviewSlide: () => {
    const previewSlides = resolvePreviewSlides(get())
    const { activeSlideId } = get()
    if (previewSlides.length === 0) return
    const currentIndex = previewSlides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex !== -1 && currentIndex < previewSlides.length - 1) {
      set({ activeSlideId: previewSlides[currentIndex + 1].id })
    }
  },
  prevPreviewSlide: () => {
    const previewSlides = resolvePreviewSlides(get())
    const { activeSlideId } = get()
    if (previewSlides.length === 0) return
    const currentIndex = previewSlides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex > 0) {
      set({ activeSlideId: previewSlides[currentIndex - 1].id })
    }
  },
  startTimer: (duration) => {
    const durationSecs = duration ?? get().countdownDuration
    set({
      countdownDuration: durationSecs,
      countdownTimeLeft: durationSecs,
      isTimerActive: true
    })
    const existingInterval = get().countdownIntervalId
    if (existingInterval) clearInterval(existingInterval)

    const interval = setInterval(() => {
      const { countdownTimeLeft } = get()
      if (countdownTimeLeft <= 1) {
        clearInterval(interval)
        set({ countdownTimeLeft: 0, isTimerActive: false, countdownIntervalId: null })
      } else {
        set({ countdownTimeLeft: countdownTimeLeft - 1 })
      }
    }, 1000)

    set({ countdownIntervalId: interval })
  },
  stopTimer: () => {
    const interval = get().countdownIntervalId
    if (interval) clearInterval(interval)
    set({ isTimerActive: false, countdownIntervalId: null })
  },
  resetTimer: () => {
    const interval = get().countdownIntervalId
    if (interval) clearInterval(interval)
    set({
      isTimerActive: false,
      countdownTimeLeft: get().countdownDuration,
      countdownIntervalId: null
    })
  },
  setupAutoAdvance: () => {
    const { liveSlides, liveSlideId, autoAdvanceTimeoutId } = get()
    if (autoAdvanceTimeoutId) {
      clearTimeout(autoAdvanceTimeoutId)
      set({ autoAdvanceTimeoutId: null })
    }

    if (liveSlides.length <= 1) return

    const activeSlide = liveSlides.find((s) => s.id === liveSlideId)
    const outputMode = useOutputStore.getState().outputMode

    if (activeSlide && activeSlide.duration && activeSlide.duration > 0 && outputMode === 'live') {
      const timeout = setTimeout(() => {
        get().nextSlide()
      }, activeSlide.duration * 1000)
      set({ autoAdvanceTimeoutId: timeout })
    }
  }
}))

useOutputStore.subscribe(() => {
  usePresentationStore.getState().setupAutoAdvance()
})
