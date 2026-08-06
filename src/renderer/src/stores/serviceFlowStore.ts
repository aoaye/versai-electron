import { create } from 'zustand'
import { ProjectSlide } from '../../../shared/types'
import { ServiceItem } from '../components/workspace/ServiceFlow'

/** Seed slides for demo item ids (opening, song1, …). Passed into store once on init. */
export const INITIAL_SLIDES_BY_ITEM_ID: Record<string, ProjectSlide[]> = {
  opening: [
    {
      id: 'opening-1',
      text: 'Welcome to our Worship Service!\nLet us open our hearts in prayer.'
    }
  ],
  song1: [
    {
      id: 'song1-1',
      text: 'O Lord my God, when I in awesome wonder\nConsider all the worlds Thy hands have made'
    },
    {
      id: 'song1-2',
      text: 'I see the stars, I hear the rolling thunder\nThy power throughout the universe displayed'
    },
    {
      id: 'song1-3',
      text: 'Then sings my soul, my Savior God, to Thee\nHow great Thou art, how great Thou art!'
    }
  ],
  song2: [
    { id: 'song2-1', text: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!' },
    { id: 'song2-2', text: 'I once was lost, but now am found\nWas blind, but now I see.' }
  ],
  scripture: [
    {
      id: 'scripture-1',
      text: 'John 3:16 (ESV)\nFor God so loved the world, that he gave his only Son,\nthat whoever believes in him should not perish but have eternal life.'
    }
  ],
  sermon: [
    { id: 'sermon-1', text: 'The Power of Grace\nSermon Key Points' },
    { id: 'sermon-2', text: '1. Grace is Unmerited Favor' },
    { id: 'sermon-3', text: '2. Grace Restores Fellowship' }
  ]
}

export type SlidesByItemId = Record<string, ProjectSlide[]>

export interface ServiceFlowState {
  items: ServiceItem[]
  activeId: string
  liveId: string
  past: ServiceItem[][]
  future: ServiceItem[][]
  /** Per-agenda-item slides — shared model for UI, save, and autosave. Not in undo (VRS-085). */
  slidesByItemId: SlidesByItemId
  setItems: (items: ServiceItem[], skipHistory?: boolean) => void
  setActiveId: (id: string) => void
  setLiveId: (id: string) => void
  setSlidesForItem: (itemId: string, slides: ProjectSlide[]) => void
  patchSlidesForItem: (itemId: string, updater: (prev: ProjectSlide[]) => ProjectSlide[]) => void
  replaceAllSlides: (record: SlidesByItemId) => void
  clearAllSlides: () => void
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  clearHistory: () => void
}

export const useServiceFlowStore = create<ServiceFlowState>((set, get) => ({
  items: [],
  activeId: '',
  liveId: '',
  past: [],
  future: [],
  slidesByItemId: { ...INITIAL_SLIDES_BY_ITEM_ID },
  setItems: (items, skipHistory = false) => {
    const currentItems = get().items
    if (skipHistory) {
      set({ items })
      return
    }
    // Only push if items are actually different to prevent duplicate undo entries
    if (currentItems !== items) {
      set({
        past: [...get().past, currentItems],
        future: [],
        items
      })
    }
  },
  setActiveId: (activeId) => set({ activeId }),
  setLiveId: (liveId) => set({ liveId }),
  setSlidesForItem: (itemId, slides) => {
    set({
      slidesByItemId: {
        ...get().slidesByItemId,
        [itemId]: slides
      }
    })
  },
  patchSlidesForItem: (itemId, updater) => {
    const prev = get().slidesByItemId[itemId] || []
    set({
      slidesByItemId: {
        ...get().slidesByItemId,
        [itemId]: updater(prev)
      }
    })
  },
  replaceAllSlides: (record) => set({ slidesByItemId: { ...record } }),
  clearAllSlides: () => set({ slidesByItemId: {} }),
  undo: () => {
    const { past, items, future } = get()
    if (past.length === 0) return
    const previous = past[past.length - 1]
    const remainingPast = past.slice(0, past.length - 1)
    set({
      past: remainingPast,
      future: [items, ...future],
      items: previous
    })
  },
  redo: () => {
    const { past, items, future } = get()
    if (future.length === 0) return
    const next = future[0]
    const remainingFuture = future.slice(1)
    set({
      past: [...past, items],
      future: remainingFuture,
      items: next
    })
  },
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  clearHistory: () => set({ past: [], future: [] })
}))

/** Read slides for an agenda item from the store (empty array if missing). */
export function getSlidesForItem(itemId: string): ProjectSlide[] {
  return useServiceFlowStore.getState().slidesByItemId[itemId] || []
}
