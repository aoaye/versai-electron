import { create } from 'zustand'

export interface MediaState {
  activeCategory: 'loops' | 'themes' | 'scriptures'
  activeBackgroundMedia: string
  setActiveCategory: (category: 'loops' | 'themes' | 'scriptures') => void
  setActiveBackgroundMedia: (media: string) => void
}

export const useMediaStore = create<MediaState>((set) => ({
  activeCategory: 'loops',
  activeBackgroundMedia: '',
  setActiveCategory: (activeCategory) => set({ activeCategory }),
  setActiveBackgroundMedia: (activeBackgroundMedia) => set({ activeBackgroundMedia })
}))
