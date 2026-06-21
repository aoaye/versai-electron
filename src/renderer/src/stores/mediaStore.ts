import { create } from 'zustand'

export interface MediaState {
  activeCategory: 'loops' | 'themes' | 'scriptures' | 'slides'
  previewBackgroundMedia: string
  liveBackgroundMedia: string
  setActiveCategory: (category: 'loops' | 'themes' | 'scriptures' | 'slides') => void
  setPreviewBackgroundMedia: (media: string) => void
  setLiveBackgroundMedia: (media: string) => void
  goLiveBackgroundMedia: () => void
}

export const useMediaStore = create<MediaState>((set) => ({
  activeCategory: 'loops',
  previewBackgroundMedia: '',
  liveBackgroundMedia: '',
  setActiveCategory: (activeCategory) => set({ activeCategory }),
  setPreviewBackgroundMedia: (previewBackgroundMedia) => set({ previewBackgroundMedia }),
  setLiveBackgroundMedia: (liveBackgroundMedia) => set({ liveBackgroundMedia }),
  goLiveBackgroundMedia: () =>
    set((state) => ({ liveBackgroundMedia: state.previewBackgroundMedia }))
}))
