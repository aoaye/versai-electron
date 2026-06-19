import { create } from 'zustand'
import { ServiceItem } from '../components/workspace/ServiceFlow'

export interface ServiceFlowState {
  items: ServiceItem[]
  activeId: string
  liveId: string
  past: ServiceItem[][]
  future: ServiceItem[][]
  setItems: (items: ServiceItem[], skipHistory?: boolean) => void
  setActiveId: (id: string) => void
  setLiveId: (id: string) => void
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
