import { create } from 'zustand'
import { Slide } from '../components/workspace/SlideEditor'

export interface PresentationState {
  slides: Slide[]
  activeSlideId: string
  setSlides: (slides: Slide[]) => void
  setActiveSlideId: (id: string) => void
  nextSlide: () => void
  prevSlide: () => void
}

export const usePresentationStore = create<PresentationState>((set, get) => ({
  slides: [],
  activeSlideId: '',
  setSlides: (slides) => set({ slides }),
  setActiveSlideId: (activeSlideId) => set({ activeSlideId }),
  nextSlide: () => {
    const { slides, activeSlideId } = get()
    if (slides.length === 0) return
    const currentIndex = slides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex !== -1 && currentIndex < slides.length - 1) {
      set({ activeSlideId: slides[currentIndex + 1].id })
    }
  },
  prevSlide: () => {
    const { slides, activeSlideId } = get()
    if (slides.length === 0) return
    const currentIndex = slides.findIndex((slide) => slide.id === activeSlideId)
    if (currentIndex > 0) {
      set({ activeSlideId: slides[currentIndex - 1].id })
    }
  }
}))
