import { create } from 'zustand'
import { ScriptureBookInfo, ScriptureVerseInfo, FavoriteScriptureInfo } from '../../../shared/types'

export interface ScriptureState {
  books: ScriptureBookInfo[]
  activeBook: ScriptureBookInfo | null
  chaptersCount: number
  activeChapter: number | null
  versesCount: number
  selectedVerseStart: number | null
  selectedVerseEnd: number | null
  loadedVerses: ScriptureVerseInfo[]
  searchResults: ScriptureVerseInfo[]
  favorites: FavoriteScriptureInfo[]
  recents: FavoriteScriptureInfo[]
  loading: boolean
  searchQuery: string

  fetchBooks: (translationId: string) => Promise<void>
  selectBook: (translationId: string, book: ScriptureBookInfo | null) => Promise<void>
  selectChapter: (translationId: string, chapter: number | null) => Promise<void>
  setVerseRange: (start: number | null, end: number | null) => void
  loadPreviewVerses: (translationId: string) => Promise<void>
  performSearch: (translationId: string, query: string) => Promise<void>
  setSearchQuery: (query: string) => void
  fetchFavorites: () => Promise<void>
  toggleFavorite: (
    bookNumber: number,
    bookName: string,
    chapter: number,
    verseStart: number,
    verseEnd: number
  ) => Promise<void>
  loadRecentsForProject: (projectId: string) => void
  addRecentScripture: (
    projectId: string,
    bookNumber: number,
    bookName: string,
    chapter: number,
    verseStart: number,
    verseEnd: number
  ) => void
  clearRecents: (projectId: string) => void
}

export const useScriptureStore = create<ScriptureState>((set, get) => ({
  books: [],
  activeBook: null,
  chaptersCount: 0,
  activeChapter: null,
  versesCount: 0,
  selectedVerseStart: null,
  selectedVerseEnd: null,
  loadedVerses: [],
  searchResults: [],
  favorites: [],
  recents: [],
  loading: false,
  searchQuery: '',

  fetchBooks: async (translationId) => {
    try {
      const res = await window.api.bible.getBooks(translationId)
      if (res.success && res.data) {
        set({ books: res.data })
      }
    } catch (err) {
      console.error('Failed to fetch Bible books:', err)
    }
  },

  selectBook: async (translationId, book) => {
    if (!book) {
      set({
        activeBook: null,
        chaptersCount: 0,
        activeChapter: null,
        versesCount: 0,
        selectedVerseStart: null,
        selectedVerseEnd: null,
        loadedVerses: []
      })
      return
    }

    try {
      const res = await window.api.bible.getChaptersCount(translationId, book.bookNumber)
      const count = res.success ? (res.data ?? 0) : 0
      set({
        activeBook: book,
        chaptersCount: count,
        activeChapter: null,
        versesCount: 0,
        selectedVerseStart: null,
        selectedVerseEnd: null,
        loadedVerses: []
      })
    } catch (err) {
      console.error('Failed to get chapters count:', err)
    }
  },

  selectChapter: async (translationId, chapter) => {
    const { activeBook } = get()
    if (!activeBook || !chapter) {
      set({
        activeChapter: null,
        versesCount: 0,
        selectedVerseStart: null,
        selectedVerseEnd: null,
        loadedVerses: []
      })
      return
    }

    try {
      const res = await window.api.bible.getVersesCount(
        translationId,
        activeBook.bookNumber,
        chapter
      )
      const count = res.success ? (res.data ?? 0) : 0
      set({
        activeChapter: chapter,
        versesCount: count,
        selectedVerseStart: null,
        selectedVerseEnd: null,
        loadedVerses: []
      })
    } catch (err) {
      console.error('Failed to get verses count:', err)
    }
  },

  setVerseRange: (start, end) => {
    set({
      selectedVerseStart: start,
      selectedVerseEnd: end
    })
  },

  loadPreviewVerses: async (translationId) => {
    const { activeBook, activeChapter, selectedVerseStart, selectedVerseEnd } = get()
    if (!activeBook || !activeChapter || !selectedVerseStart) {
      set({ loadedVerses: [] })
      return
    }

    try {
      set({ loading: true })
      const res = await window.api.bible.getVersesByRange(
        translationId,
        activeBook.bookNumber,
        activeChapter,
        selectedVerseStart,
        selectedVerseEnd ?? selectedVerseStart
      )
      if (res.success && res.data) {
        set({ loadedVerses: res.data, loading: false })
      } else {
        set({ loadedVerses: [], loading: false })
      }
    } catch (err) {
      console.error('Failed to load verses range:', err)
      set({ loadedVerses: [], loading: false })
    }
  },

  performSearch: async (translationId, query) => {
    if (!query.trim()) {
      set({ searchResults: [] })
      return
    }

    try {
      set({ loading: true, searchQuery: query })
      const res = await window.api.bible.search(translationId, query)
      if (res.success && res.data) {
        set({ searchResults: res.data, loading: false })
      } else {
        set({ searchResults: [], loading: false })
      }
    } catch (err) {
      console.error('Failed to perform keyword search:', err)
      set({ searchResults: [], loading: false })
    }
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query })
  },

  fetchFavorites: async () => {
    try {
      const res = await window.api.bible.getFavorites()
      if (res.success && res.data) {
        set({ favorites: res.data })
      }
    } catch (err) {
      console.error('Failed to fetch favorite scriptures:', err)
    }
  },

  toggleFavorite: async (bookNumber, bookName, chapter, verseStart, verseEnd) => {
    const { favorites } = get()
    const existing = favorites.find(
      (f) =>
        f.bookNumber === bookNumber &&
        f.chapter === chapter &&
        f.verseStart === verseStart &&
        f.verseEnd === verseEnd
    )

    try {
      if (existing) {
        const res = await window.api.bible.deleteFavorite(existing.id)
        if (res.success) {
          set({ favorites: favorites.filter((f) => f.id !== existing.id) })
        }
      } else {
        const res = await window.api.bible.addFavorite(
          bookNumber,
          bookName,
          chapter,
          verseStart,
          verseEnd
        )
        if (res.success && res.data) {
          set({ favorites: [...favorites, res.data] })
        }
      }
    } catch (err) {
      console.error('Failed to toggle favorite scripture:', err)
    }
  },

  loadRecentsForProject: (projectId) => {
    try {
      const key = `recents-scriptures-${projectId}`
      const saved = localStorage.getItem(key)
      if (saved) {
        set({ recents: JSON.parse(saved) })
      } else {
        set({ recents: [] })
      }
    } catch (err) {
      console.error('Failed to load recent scriptures:', err)
      set({ recents: [] })
    }
  },

  addRecentScripture: (projectId, bookNumber, bookName, chapter, verseStart, verseEnd) => {
    const { recents } = get()
    const keyString = `${bookNumber}-${chapter}-${verseStart}-${verseEnd}`

    const filtered = recents.filter(
      (r) => `${r.bookNumber}-${r.chapter}-${r.verseStart}-${r.verseEnd}` !== keyString
    )

    const newRecent: FavoriteScriptureInfo = {
      id: Math.random().toString(36).substring(2, 9),
      bookNumber,
      bookName,
      chapter,
      verseStart,
      verseEnd,
      createdAt: new Date()
    }

    const updated = [newRecent, ...filtered].slice(0, 20)
    set({ recents: updated })

    try {
      localStorage.setItem(`recents-scriptures-${projectId}`, JSON.stringify(updated))
    } catch (err) {
      console.error('Failed to save recent scriptures:', err)
    }
  },

  clearRecents: (projectId) => {
    set({ recents: [] })
    try {
      localStorage.removeItem(`recents-scriptures-${projectId}`)
    } catch (err) {
      console.error('Failed to clear recent scriptures:', err)
    }
  }
}))
