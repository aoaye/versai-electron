import { create } from 'zustand'
import { Slide } from '../components/workspace/SlideEditor'
import { useOutputStore } from './outputStore'
import { useServiceFlowStore } from './serviceFlowStore'

export interface PresentationState {
  slides: Slide[] // preview slides
  activeSlideId: string // preview slide selection ID
  liveSlides: Slide[] // live slides
  liveSlideId: string // live slide selection ID
  setSlides: (slides: Slide[]) => void
  setActiveSlideId: (id: string) => void
  setLiveSlides: (slides: Slide[]) => void
  setLiveSlideId: (id: string) => void
  goLive: () => void
  nextSlide: () => void // navigates live slides
  prevSlide: () => void // navigates live slides
  nextPreviewSlide: () => void // navigates preview slides
  prevPreviewSlide: () => void // navigates preview slides
}

export const usePresentationStore = create<PresentationState>((set, get) => ({
  slides: [],
  activeSlideId: '',
  liveSlides: [],
  liveSlideId: '',
  setSlides: (slides) => set({ slides }),
  setActiveSlideId: (activeSlideId) => set({ activeSlideId }),
  setLiveSlides: (liveSlides) => set({ liveSlides }),
  setLiveSlideId: (liveSlideId) => set({ liveSlideId }),
  goLive: () => {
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
  },
  nextSlide: () => {
    const { liveSlides, liveSlideId } = get()
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex !== -1 && currentIndex < liveSlides.length - 1) {
      const nextSlide = liveSlides[currentIndex + 1]
      set({ liveSlideId: nextSlide.id })
      useOutputStore.getState().setLiveOutputText(nextSlide.text)
    }
  },
  prevSlide: () => {
    const { liveSlides, liveSlideId } = get()
    if (liveSlides.length === 0) return
    const currentIndex = liveSlides.findIndex((slide) => slide.id === liveSlideId)
    if (currentIndex > 0) {
      const prevSlide = liveSlides[currentIndex - 1]
      set({ liveSlideId: prevSlide.id })
      useOutputStore.getState().setLiveOutputText(prevSlide.text)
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
  }
}))
