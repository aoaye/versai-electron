import { create } from 'zustand'
import { ProjectSlide } from '../../../shared/types'
import { useOutputStore } from './outputStore'
import { useServiceFlowStore } from './serviceFlowStore'
import { useMediaStore } from './mediaStore'
import { startPerfTimer } from '../boot/perfMetrics'
import { logPerfMs } from '../diagnostics/log'

export interface PresentationState {
  slides: ProjectSlide[] // preview slides
  activeSlideId: string // preview slide selection ID
  liveSlides: ProjectSlide[] // live slides
  liveSlideId: string // live slide selection ID
  countdownDuration: number
  countdownTimeLeft: number
  isTimerActive: boolean
  countdownIntervalId?: ReturnType<typeof setInterval> | null
  autoAdvanceTimeoutId?: ReturnType<typeof setTimeout> | null
  loop: boolean
  setSlides: (slides: ProjectSlide[]) => void
  setActiveSlideId: (id: string) => void
  setLiveSlides: (slides: ProjectSlide[]) => void
  setLiveSlideId: (id: string) => void
  setLoop: (loop: boolean) => void
  goLive: () => void
  nextSlide: () => void // navigates live slides
  prevSlide: () => void // navigates live slides
  nextPreviewSlide: () => void // navigates preview slides
  prevPreviewSlide: () => void // navigates preview slides
  startTimer: (duration?: number) => void
  stopTimer: () => void
  resetTimer: () => void
  timerPresets: number[]
  addTimerPreset: (seconds: number) => void
  removeTimerPreset: (seconds: number) => void
  setupAutoAdvance: () => void
}

export const usePresentationStore = create<PresentationState>((set, get) => ({
  slides: [],
  activeSlideId: '',
  liveSlides: [],
  liveSlideId: '',
  countdownDuration: 300,
  countdownTimeLeft: 300,
  isTimerActive: false,
  countdownIntervalId: null,
  autoAdvanceTimeoutId: null,
  loop: true,
  timerPresets: (() => {
    try {
      const stored = localStorage.getItem('versai_timer_presets')
      return stored ? JSON.parse(stored) : [300, 600]
    } catch {
      return [300, 600]
    }
  })(),
  setSlides: (slides) => set({ slides }),
  setActiveSlideId: (activeSlideId) => set({ activeSlideId }),
  setLiveSlides: (liveSlides) => {
    set({ liveSlides })
    get().setupAutoAdvance()
  },
  setLiveSlideId: (liveSlideId) => {
    set({ liveSlideId })
    get().setupAutoAdvance()
  },
  setLoop: (loop) => set({ loop }),
  goLive: () => {
    const timer = startPerfTimer()
    const { slides, activeSlideId } = get()
    const activePreviewText = slides.find((slide) => slide.id === activeSlideId)?.text || ''
    set({
      liveSlides: slides,
      liveSlideId: activeSlideId
    })
    useOutputStore.getState().setLiveOutputText(activePreviewText)
    const activeServiceId = useServiceFlowStore.getState().activeId
    if (activeServiceId) {
      useServiceFlowStore.getState().setLiveId(activeServiceId)
    }
    useMediaStore.getState().goLiveBackgroundMedia()
    get().setupAutoAdvance()
    logPerfMs('slide_transition_ms', timer.end(), { action: 'goLive', slideId: activeSlideId })
  },
  nextSlide: () => {
    const { liveSlides, liveSlideId, loop } = get()
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex !== -1) {
      if (currentIndex === liveSlides.length - 1 && !loop) {
        // Stop at the last slide. Clear any timer.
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
      useOutputStore.getState().setLiveOutputText(nextSlide.text)
      get().setupAutoAdvance()
      logPerfMs('slide_transition_ms', timer.end(), { action: 'nextSlide', slideId: nextSlide.id })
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
      useOutputStore.getState().setLiveOutputText(prevSlide.text)
      get().setupAutoAdvance()
    }
  },
  nextPreviewSlide: () => {
    const { slides, activeSlideId } = get()
    if (slides.length === 0) return
    const currentIndex = slides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex !== -1 && currentIndex < slides.length - 1) {
      set({ activeSlideId: slides[currentIndex + 1].id })
    }
  },
  prevPreviewSlide: () => {
    const { slides, activeSlideId } = get()
    if (slides.length === 0) return
    const currentIndex = slides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex > 0) {
      set({ activeSlideId: slides[currentIndex - 1].id })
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
  addTimerPreset: (seconds) => {
    const { timerPresets } = get()
    if (timerPresets.includes(seconds)) return
    const updated = [...timerPresets, seconds].sort((a, b) => a - b)
    set({ timerPresets: updated })
    try {
      localStorage.setItem('versai_timer_presets', JSON.stringify(updated))
    } catch (e) {
      console.error(e)
    }
  },
  removeTimerPreset: (seconds) => {
    const { timerPresets } = get()
    const updated = timerPresets.filter((p) => p !== seconds)
    set({ timerPresets: updated })
    try {
      localStorage.setItem('versai_timer_presets', JSON.stringify(updated))
    } catch (e) {
      console.error(e)
    }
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

// Subscribe to output mode changes to pause/resume auto-advance timers
useOutputStore.subscribe(() => {
  usePresentationStore.getState().setupAutoAdvance()
})
