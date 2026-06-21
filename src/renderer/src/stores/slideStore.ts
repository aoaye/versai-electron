import { create } from 'zustand'
import { SlideInfo } from '../../../shared/types'

export interface SlideState {
  slidesList: SlideInfo[]
  loading: boolean
  fetchSlides: () => Promise<void>
  createSlideDeck: (title: string, content: string) => Promise<void>
  updateSlideDeck: (id: string, title: string, content: string) => Promise<void>
  deleteSlideDeck: (id: string) => Promise<void>
}

export const useSlideStore = create<SlideState>((set, get) => ({
  slidesList: [],
  loading: false,

  fetchSlides: async () => {
    set({ loading: true })
    try {
      const res = await window.api.slides.getAll()
      if (res.success && res.data) {
        set({ slidesList: res.data, loading: false })
      } else {
        set({ loading: false })
      }
    } catch (err) {
      console.error('Failed to fetch slide decks:', err)
      set({ loading: false })
    }
  },

  createSlideDeck: async (title: string, content: string) => {
    const id = `slides-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const now = new Date()
    const newDeck: SlideInfo = {
      id,
      title,
      content,
      createdAt: now,
      updatedAt: now
    }

    try {
      const res = await window.api.slides.create(newDeck)
      if (res.success) {
        await get().fetchSlides()
      }
    } catch (err) {
      console.error('Failed to create slide deck:', err)
    }
  },

  updateSlideDeck: async (id: string, title: string, content: string) => {
    try {
      const res = await window.api.slides.update(id, { title, content, updatedAt: new Date() })
      if (res.success) {
        await get().fetchSlides()
      }
    } catch (err) {
      console.error('Failed to update slide deck:', err)
    }
  },

  deleteSlideDeck: async (id: string) => {
    try {
      const res = await window.api.slides.delete(id)
      if (res.success) {
        await get().fetchSlides()
      }
    } catch (err) {
      console.error('Failed to delete slide deck:', err)
    }
  }
}))
