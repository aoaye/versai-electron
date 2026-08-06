import { create } from 'zustand'
import { SlideInfo } from '../../../shared/types'

export interface SlideState {
  slidesList: SlideInfo[]
  loading: boolean
  categoryFilter: string
  searchQuery: string
  setCategoryFilter: (category: string) => void
  setSearchQuery: (query: string) => void
  fetchSlides: () => Promise<void>
  createSlideDeck: (title: string, content: string, category?: string) => Promise<void>
  updateSlideDeck: (id: string, title: string, content: string, category?: string) => Promise<void>
  cloneSlideDeck: (id: string) => Promise<void>
  importPptxDeck: (filePath?: string) => Promise<SlideInfo | null>
  deleteSlideDeck: (id: string) => Promise<void>
}

export const useSlideStore = create<SlideState>((set, get) => ({
  slidesList: [],
  loading: false,
  categoryFilter: 'All',
  searchQuery: '',

  setCategoryFilter: (categoryFilter: string) => set({ categoryFilter }),
  setSearchQuery: (searchQuery: string) => set({ searchQuery }),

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

  createSlideDeck: async (title: string, content: string, category = 'General') => {
    const id = `slides-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    const now = new Date()
    const newDeck: SlideInfo = {
      id,
      title,
      category,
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

  updateSlideDeck: async (id: string, title: string, content: string, category?: string) => {
    try {
      const updateData: Partial<Omit<SlideInfo, 'id' | 'createdAt'>> = {
        title,
        content,
        updatedAt: new Date()
      }
      if (category !== undefined) {
        updateData.category = category
      }
      const res = await window.api.slides.update(id, updateData)
      if (res.success) {
        await get().fetchSlides()
      }
    } catch (err) {
      console.error('Failed to update slide deck:', err)
    }
  },

  cloneSlideDeck: async (id: string) => {
    try {
      const res = await window.api.slides.clone(id)
      if (res.success) {
        await get().fetchSlides()
      }
    } catch (err) {
      console.error('Failed to clone slide deck:', err)
    }
  },

  importPptxDeck: async (filePath?: string): Promise<SlideInfo | null> => {
    set({ loading: true })
    try {
      const res = await window.api.slides.importPptx(filePath)
      if (res.success && res.data) {
        await get().fetchSlides()
        return res.data
      } else {
        set({ loading: false })
        return null
      }
    } catch (err) {
      console.error('Failed to import PPTX slide deck:', err)
      set({ loading: false })
      return null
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
