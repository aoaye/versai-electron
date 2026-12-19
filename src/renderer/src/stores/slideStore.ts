import { create } from 'zustand'
import { SlideInfo } from '../../../shared/types'

export interface SlideState {
  slidesList: SlideInfo[]
  recentUsed: SlideInfo[]
  mostUsed: SlideInfo[]
  favoriteSlides: SlideInfo[]
  loading: boolean
  categoryFilter: string
  searchQuery: string
  setCategoryFilter: (category: string) => void
  setSearchQuery: (query: string) => void
  fetchSlides: () => Promise<void>
  fetchUsageLists: (limit?: number) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  logUsage: (id: string) => Promise<void>
  createSlideDeck: (title: string, content: string, category?: string) => Promise<SlideInfo | null>
  updateSlideDeck: (id: string, title: string, content: string, category?: string) => Promise<void>
  cloneSlideDeck: (id: string) => Promise<boolean>
  importPptxDeck: (filePath?: string) => Promise<SlideInfo | null>
  deleteSlideDeck: (id: string) => Promise<boolean>
}

export const useSlideStore = create<SlideState>((set, get) => ({
  slidesList: [],
  recentUsed: [],
  mostUsed: [],
  favoriteSlides: [],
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
      void get().fetchUsageLists()
    } catch (err) {
      console.error('Failed to fetch slide decks:', err)
      set({ loading: false })
    }
  },

  fetchUsageLists: async (limit = 12) => {
    try {
      const [recentRes, mostRes, favRes] = await Promise.all([
        window.api.slides.getRecentUsed(limit),
        window.api.slides.getMostUsed(limit),
        window.api.slides.getFavorites(50)
      ])
      set({
        recentUsed: recentRes.success && recentRes.data ? recentRes.data : [],
        mostUsed: mostRes.success && mostRes.data ? mostRes.data : [],
        favoriteSlides: favRes.success && favRes.data ? favRes.data : []
      })
    } catch (err) {
      console.error('Failed to fetch slide usage lists:', err)
    }
  },

  toggleFavorite: async (id: string) => {
    try {
      const res = await window.api.slides.toggleFavorite(id)
      if (!res.success) return
      set((state) => ({
        slidesList: state.slidesList.map((d) =>
          d.id === id ? { ...d, isFavorite: !d.isFavorite } : d
        )
      }))
      await get().fetchUsageLists()
    } catch (err) {
      console.error('Failed to toggle slide favorite:', err)
    }
  },

  logUsage: async (id: string) => {
    try {
      await window.api.slides.logUsage(id)
      void get().fetchUsageLists()
    } catch (err) {
      console.error('Failed to log slide usage:', err)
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
        return newDeck
      }
    } catch (err) {
      console.error('Failed to create slide deck:', err)
    }
    return null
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
        const { reconcileAgendaDeckUpdate } = await import('../agenda/reconcileAgendaWithLibrary')
        reconcileAgendaDeckUpdate(
          res.data ?? {
            id,
            title,
            content,
            category: category ?? 'General',
            createdAt: new Date(),
            updatedAt: new Date()
          }
        )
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
        return true
      }
    } catch (err) {
      console.error('Failed to clone slide deck:', err)
    }
    return false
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
        return true
      }
    } catch (err) {
      console.error('Failed to delete slide deck:', err)
    }
    return false
  }
}))
