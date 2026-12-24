import { create } from 'zustand'
import { ProjectItem, ProjectSlide } from '../../../shared/types'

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

export interface AgendaSnapshot {
  items: ProjectItem[]
  slidesByItemId: SlidesByItemId
  activeId: string
}

// Draft edits replace arrays rather than modifying them. History shares unchanged
// payloads. Live identity and the on-air presentation stay outside this history.
const HISTORY_LIMIT = 100
function snapshot({ items, slidesByItemId, activeId }: AgendaSnapshot): AgendaSnapshot {
  return { items, slidesByItemId, activeId }
}

export interface ServiceFlowState extends AgendaSnapshot {
  planEpoch: number
  liveItem?: ProjectItem
  liveId: string
  past: AgendaSnapshot[]
  future: AgendaSnapshot[]
  commitDraft: (next: AgendaSnapshot, replace?: boolean) => void
  loadDraft: (next: AgendaSnapshot) => void
  setItems: (items: ProjectItem[], skipHistory?: boolean) => void
  setActiveId: (id: string) => void
  setLiveId: (id: string, captured?: ProjectItem) => void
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
  planEpoch: 0,
  items: [],
  activeId: '',
  liveId: '',
  past: [],
  future: [],
  slidesByItemId: { ...INITIAL_SLIDES_BY_ITEM_ID },
  loadDraft: (next) =>
    set({ planEpoch: get().planEpoch + 1, ...snapshot(next), past: [], future: [] }),
  commitDraft: (next, replace = false) =>
    set((state) => {
      if (
        state.items === next.items &&
        state.slidesByItemId === next.slidesByItemId &&
        state.activeId === next.activeId
      )
        return state
      return {
        ...snapshot(next),
        planEpoch: state.planEpoch + Number(replace),
        past: [...state.past.slice(1 - HISTORY_LIMIT), snapshot(state)],
        future: []
      }
    }),
  setItems: (items, skipHistory = false) => {
    const state = get()
    if (skipHistory) {
      state.loadDraft({ ...state, items })
      return
    }
    if (items === state.items) return
    const ids = new Set(items.map((item) => item.id))
    const slidesByItemId = Object.keys(state.slidesByItemId).some((id) => !ids.has(id))
      ? Object.fromEntries(Object.entries(state.slidesByItemId).filter(([id]) => ids.has(id)))
      : state.slidesByItemId
    const oldIndex = state.items.findIndex((item) => item.id === state.activeId)
    const activeId =
      oldIndex >= 0 && !ids.has(state.activeId)
        ? (items[Math.min(oldIndex, items.length - 1)]?.id ?? '')
        : state.activeId
    state.commitDraft({ items, slidesByItemId, activeId })
  },
  setActiveId: (activeId) => set({ activeId }),
  setLiveId: (liveId, captured) =>
    set((state) => ({ liveId, liveItem: captured ?? state.items.find((i) => i.id === liveId) })),
  setSlidesForItem: (id, slides) => {
    const state = get()
    if (state.slidesByItemId[id] === slides) return
    state.commitDraft({ ...state, slidesByItemId: { ...state.slidesByItemId, [id]: slides } })
  },
  patchSlidesForItem: (id, updater) =>
    get().setSlidesForItem(id, updater(get().slidesByItemId[id] ?? [])),
  replaceAllSlides: (record) => get().commitDraft({ ...get(), slidesByItemId: record }),
  clearAllSlides: () => get().replaceAllSlides({}),
  undo: () =>
    set((state) => {
      const previous = state.past.at(-1)
      return previous
        ? {
            ...previous,
            planEpoch: state.planEpoch + 1,
            past: state.past.slice(0, -1),
            future: [snapshot(state), ...state.future]
          }
        : state
    }),
  redo: () =>
    set((state) => {
      const next = state.future[0]
      return next
        ? {
            ...next,
            planEpoch: state.planEpoch + 1,
            past: [...state.past, snapshot(state)],
            future: state.future.slice(1)
          }
        : state
    }),
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  clearHistory: () => set({ past: [], future: [] })
}))

/** Read slides for an agenda item from the store (empty array if missing). */
export function getSlidesForItem(itemId: string): ProjectSlide[] {
  return useServiceFlowStore.getState().slidesByItemId[itemId] || []
}
