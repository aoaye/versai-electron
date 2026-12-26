import { lyricSteps } from '../../../shared/lyricPages'
import { useSettingsStore } from './settingsStore'
// Output-specific pages share one Live slide and tracker anchor. Only a slide
// boundary records SLIDE_DISPLAYED, in either direction.
function stepsFor(slide: ProjectSlide): number {
  return (useServiceFlowStore.getState().liveItem?.type ?? slide.generatedContentType) === 'song'
    ? lyricSteps(slide, useSettingsStore.getState().outputs)
    : 1
}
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
  lyricStep: number
  liveSlideId: string
  previewLockedToLive: boolean
  previewSource: PresentationPreviewSource | null
  liveTakenFrom: PresentationLiveSnapshot | null
  autoAdvanceTimeoutId?: ReturnType<typeof setTimeout> | null
  loop: boolean
  setTransientPreviewSlides: (slides: ProjectSlide[]) => void
  clearTransientPreviewSlides: () => void
  setActiveSlideId: (id: string) => void
  lockPreviewToSlide: (id: string) => void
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
  setupAutoAdvance: () => void
}

export const usePresentationStore = create<PresentationState>((set, get) => ({
  transientPreviewSlides: [],
  activeSlideId: '',
  liveSlides: [],
  lyricStep: 0,
  liveSlideId: '',
  previewLockedToLive: true,
  previewSource: null,
  liveTakenFrom: null,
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
    const state = get()
    if (state.activeSlideId === activeSlideId && !state.previewLockedToLive) return
    set({ activeSlideId, previewLockedToLive: false })
  },
  lockPreviewToSlide: (activeSlideId) => {
    set({ activeSlideId, previewLockedToLive: true })
  },
  setLiveSlides: (liveSlides) => {
    set({ liveSlides })
    get().setupAutoAdvance()
  },
  setLiveSlideId: (liveSlideId) => {
    set({ liveSlideId, lyricStep: 0 })
    if (liveSlideId) {
      useOutputStore.getState().setLastClearedLive(null)
    }
    get().setupAutoAdvance()
  },
  setLoop: (loop) => set({ loop }),
  setPreviewSource: (previewSource) => set({ previewSource }),
  clearPreviewSource: () => set({ previewSource: null }),
  recordLiveTake: () => {
    const { previewSource, loop } = get()
    const { liveItem } = useServiceFlowStore.getState()
    set({
      liveTakenFrom: {
        loop: liveItem ? (liveItem.type === 'presentation' ? (liveItem.loop ?? true) : true) : loop,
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
    const activeServiceId = useServiceFlowStore.getState().activeId
    set({
      lyricStep: 0,
      liveSlides: previewSlides,
      liveSlideId: activeSlideId,
      previewLockedToLive: true
    })
    useOutputStore.getState().setLastClearedLive(null)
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
      source: get().liveTakenFrom?.takenFrom,
      nextLiveId: activeServiceId,
      nextSlides: previewSlides,
      nextSlideId: activeSlideId
    })
  },
  nextSlide: () => {
    if (useOutputStore.getState().isFrozen) return
    const { liveSlides, liveSlideId, liveTakenFrom, loop: previewLoop } = get()
    const loop = liveTakenFrom?.loop ?? previewLoop
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex === -1) return
    if (get().lyricStep + 1 < stepsFor(liveSlides[currentIndex])) {
      set({ lyricStep: get().lyricStep + 1 })
      get().setupAutoAdvance()
      return
    }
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
    const previewHasTarget = resolvePreviewSlides(get()).some((s) => s.id === nextSlide.id)
    set(
      previewHasTarget
        ? {
            lyricStep: 0,
            liveSlideId: nextSlide.id,
            activeSlideId: nextSlide.id,
            previewLockedToLive: true
          }
        : { lyricStep: 0, liveSlideId: nextSlide.id }
    )
    syncLiveOutputText(nextSlide.text)
    get().setupAutoAdvance()
    logPerfMs('slide_transition_ms', timer.end(), { action: 'nextSlide', slideId: nextSlide.id })
    recordLiveSlideChange({
      action: 'next',
      liveId: useServiceFlowStore.getState().liveId,
      source: get().liveTakenFrom?.takenFrom,
      slides: liveSlides,
      slide: nextSlide
    })
  },
  prevSlide: () => {
    if (useOutputStore.getState().isFrozen) return
    const { liveSlides, liveSlideId, liveTakenFrom, loop: previewLoop } = get()
    const loop = liveTakenFrom?.loop ?? previewLoop
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex === -1) return
    if (get().lyricStep > 0) {
      set({ lyricStep: get().lyricStep - 1 })
      get().setupAutoAdvance()
      return
    }
    if (currentIndex === 0 && !loop) {
      return
    }
    const prevIndex = (currentIndex - 1 + liveSlides.length) % liveSlides.length
    const prevSlide = liveSlides[prevIndex]
    const previewHasTarget = resolvePreviewSlides(get()).some((s) => s.id === prevSlide.id)
    set(
      previewHasTarget
        ? {
            lyricStep: stepsFor(prevSlide) - 1,
            liveSlideId: prevSlide.id,
            activeSlideId: prevSlide.id,
            previewLockedToLive: true
          }
        : { lyricStep: stepsFor(prevSlide) - 1, liveSlideId: prevSlide.id }
    )
    syncLiveOutputText(prevSlide.text)
    get().setupAutoAdvance()
    recordLiveSlideChange({
      action: 'previous',
      liveId: useServiceFlowStore.getState().liveId,
      source: get().liveTakenFrom?.takenFrom,
      slides: liveSlides,
      slide: prevSlide
    })
  },
  nextPreviewSlide: () => {
    const previewSlides = resolvePreviewSlides(get())
    const { activeSlideId } = get()
    if (previewSlides.length === 0) return
    const currentIndex = previewSlides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex !== -1 && currentIndex < previewSlides.length - 1) {
      set({ activeSlideId: previewSlides[currentIndex + 1].id, previewLockedToLive: false })
    }
  },
  prevPreviewSlide: () => {
    const previewSlides = resolvePreviewSlides(get())
    const { activeSlideId } = get()
    if (previewSlides.length === 0) return
    const currentIndex = previewSlides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex > 0) {
      set({ activeSlideId: previewSlides[currentIndex - 1].id, previewLockedToLive: false })
    }
  },
  setupAutoAdvance: () => {
    const { liveSlides, liveSlideId, autoAdvanceTimeoutId } = get()
    if (autoAdvanceTimeoutId) {
      clearTimeout(autoAdvanceTimeoutId)
      set({ autoAdvanceTimeoutId: null })
    }

    if (liveSlides.length <= 1) return

    const { outputMode, isFrozen } = useOutputStore.getState()
    if (isFrozen) return

    const activeSlide = liveSlides.find((s) => s.id === liveSlideId)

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
