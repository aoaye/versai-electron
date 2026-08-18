import { create } from 'zustand'
import type {
  FavoriteScriptureInfo,
  ScriptureBookInfo,
  ScriptureRef,
  ScriptureSelection,
  ScriptureVerseInfo,
  VerseAnchor,
  VerseSegment
} from '../../../shared/types'
import {
  applyPointerGesture,
  expandWholeChapter,
  filterVerses,
  normalizeSegments,
  replaceWithRange,
  selectionCursorsFromSegments,
  segmentsFromScriptureRef,
  type PointerMods
} from '../../../shared/scriptureReference'
import {
  readScriptureRecents,
  writeScriptureRecents,
  removeScriptureRecents
} from '../storage/localPreferences'

let previewLoadGeneration = 0

export function emptyScriptureSelection(translationId = ''): ScriptureSelection {
  return { translationId, segments: [] }
}

function selectionReset(
  translationId = ''
): Pick<
  ScriptureState,
  'selection' | 'selectionAnchor' | 'selectionFocus' | 'loadedVerses' | 'selectionVerses'
> {
  return {
    selection: emptyScriptureSelection(translationId),
    selectionAnchor: null,
    selectionFocus: null,
    loadedVerses: [],
    selectionVerses: []
  }
}

function loadedFromSelection(
  verses: ScriptureVerseInfo[],
  segments: VerseSegment[]
): ScriptureVerseInfo[] {
  if (segments.length === 0) return []
  return filterVerses(verses, segments)
}

export interface ScriptureState {
  books: ScriptureBookInfo[]
  activeBook: ScriptureBookInfo | null
  chaptersCount: number
  activeChapter: number | null
  versesCount: number
  selection: ScriptureSelection
  selectionAnchor: VerseAnchor | null
  selectionFocus: VerseAnchor | null
  chapterVerses: ScriptureVerseInfo[]
  selectionVerses: ScriptureVerseInfo[]
  loadedVerses: ScriptureVerseInfo[]
  searchResults: ScriptureVerseInfo[]
  favorites: FavoriteScriptureInfo[]
  recents: FavoriteScriptureInfo[]
  loading: boolean
  searchQuery: string

  fetchBooks: (translationId: string) => Promise<void>
  selectBook: (
    translationId: string,
    book: ScriptureBookInfo | null,
    options?: { preserveSelection?: boolean }
  ) => Promise<void>
  selectChapter: (
    translationId: string,
    chapter: number | null,
    options?: { preserveSelection?: boolean }
  ) => Promise<void>
  ensureBookAndChapter: (
    translationId: string,
    book: ScriptureBookInfo,
    chapter: number,
    options?: { preserveSelection?: boolean }
  ) => Promise<void>
  setSelection: (segments: VerseSegment[], translationId?: string) => void
  applyScriptureRef: (ref: ScriptureRef) => Promise<void>
  applyVersePointer: (
    bookNumber: number,
    bookName: string,
    chapter: number,
    verse: number,
    mods: PointerMods
  ) => void
  moveSelectionFocus: (verse: number) => void
  selectAllInChapter: () => void
  clearSelection: () => void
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
  selection: emptyScriptureSelection(),
  selectionAnchor: null,
  selectionFocus: null,
  chapterVerses: [],
  selectionVerses: [],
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

  selectBook: async (translationId, book, options) => {
    const keepSelection = options?.preserveSelection === true
    if (!book) {
      set({
        activeBook: null,
        chaptersCount: 0,
        activeChapter: null,
        versesCount: 0,
        chapterVerses: [],
        ...(keepSelection ? {} : selectionReset(translationId))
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
        chapterVerses: [],
        ...(keepSelection ? {} : selectionReset(translationId))
      })
    } catch (err) {
      console.error('Failed to get chapters count:', err)
    }
  },

  selectChapter: async (translationId, chapter, options) => {
    const keepSelection = options?.preserveSelection === true
    const { activeBook } = get()
    if (!activeBook || !chapter) {
      set({
        activeChapter: null,
        versesCount: 0,
        chapterVerses: [],
        ...(keepSelection ? {} : selectionReset(translationId))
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
        chapterVerses: [],
        ...(keepSelection ? {} : selectionReset(translationId))
      })
    } catch (err) {
      console.error('Failed to get verses count:', err)
    }
  },

  ensureBookAndChapter: async (translationId, book, chapter, options) => {
    if (get().activeBook?.bookNumber !== book.bookNumber) {
      await get().selectBook(translationId, book, options)
    }
    if (get().activeChapter !== chapter) {
      await get().selectChapter(translationId, chapter, options)
    }
  },

  setSelection: (segments, translationId) => {
    const { selectionVerses, chapterVerses, selection, versesCount } = get()
    const next: ScriptureSelection = {
      translationId: translationId ?? selection.translationId,
      segments
    }
    const cursors = selectionCursorsFromSegments(segments, versesCount)
    set({
      selection: next,
      selectionAnchor: cursors.anchor,
      selectionFocus: cursors.focus,
      loadedVerses: loadedFromSelection(
        selectionVerses.length > 0 ? selectionVerses : chapterVerses,
        segments
      )
    })
  },

  applyScriptureRef: async (ref) => {
    const { books, selection } = get()
    const book = books.find((entry) => entry.bookNumber === ref.bookNumber) ?? {
      bookNumber: ref.bookNumber,
      bookName: ref.bookName,
      bookAbbreviation: ref.bookName.substring(0, 3)
    }
    await get().ensureBookAndChapter(ref.translationId, book, ref.chapter, {
      preserveSelection: true
    })
    set({ selectionVerses: [] })
    get().setSelection(segmentsFromScriptureRef(ref), ref.translationId || selection.translationId)
    await get().loadPreviewVerses(ref.translationId)
  },

  applyVersePointer: (bookNumber, bookName, chapter, verse, mods) => {
    const { selection, selectionAnchor, selectionVerses, chapterVerses, versesCount } = get()
    const next = applyPointerGesture(
      expandWholeChapter(selection.segments, bookNumber, bookName, chapter, versesCount),
      selectionAnchor,
      bookNumber,
      bookName,
      chapter,
      verse,
      mods
    )
    const versePool = selectionVerses.length > 0 ? selectionVerses : chapterVerses
    set({
      selection: { ...selection, segments: next.segments },
      selectionAnchor: next.anchor,
      selectionFocus: { bookNumber, chapter, verse },
      loadedVerses: loadedFromSelection(versePool, next.segments)
    })
  },

  moveSelectionFocus: (verse) => {
    const { activeBook, activeChapter, versesCount } = get()
    if (!activeBook || !activeChapter || versesCount < 1) return
    const next = Math.min(versesCount, Math.max(1, verse))
    set({
      selectionFocus: {
        bookNumber: activeBook.bookNumber,
        chapter: activeChapter,
        verse: next
      }
    })
  },

  selectAllInChapter: () => {
    const { activeBook, activeChapter, versesCount, selection, selectionVerses, chapterVerses } =
      get()
    if (!activeBook || !activeChapter || versesCount < 1) return
    const others = selection.segments.filter(
      (segment) => segment.bookNumber !== activeBook.bookNumber || segment.chapter !== activeChapter
    )
    const segments = normalizeSegments([
      ...others,
      ...replaceWithRange(activeBook.bookNumber, activeBook.bookName, activeChapter, 1, versesCount)
    ])
    const versePool = selectionVerses.length > 0 ? selectionVerses : chapterVerses
    set({
      selection: { ...selection, segments },
      selectionAnchor: { bookNumber: activeBook.bookNumber, chapter: activeChapter, verse: 1 },
      selectionFocus: {
        bookNumber: activeBook.bookNumber,
        chapter: activeChapter,
        verse: versesCount
      },
      loadedVerses: loadedFromSelection(versePool, segments)
    })
  },

  clearSelection: () => {
    const { selection } = get()
    set({
      selection: emptyScriptureSelection(selection.translationId),
      selectionAnchor: null,
      selectionFocus: null,
      loadedVerses: []
    })
  },

  loadPreviewVerses: async (translationId) => {
    const generation = ++previewLoadGeneration
    const { activeBook, activeChapter, selection } = get()
    if (!activeBook || !activeChapter) {
      set({ chapterVerses: [], selectionVerses: [], loadedVerses: [] })
      return
    }

    const chapterKeys = new Map<string, { bookNumber: number; chapter: number }>()
    chapterKeys.set(`${activeBook.bookNumber}:${activeChapter}`, {
      bookNumber: activeBook.bookNumber,
      chapter: activeChapter
    })
    for (const segment of selection.segments) {
      chapterKeys.set(`${segment.bookNumber}:${segment.chapter}`, {
        bookNumber: segment.bookNumber,
        chapter: segment.chapter
      })
    }

    try {
      set({ loading: true })
      const collected: ScriptureVerseInfo[] = []
      for (const target of chapterKeys.values()) {
        const res = await window.api.bible.getVersesByRange(
          translationId,
          target.bookNumber,
          target.chapter,
          null,
          null
        )
        if (res.success && res.data) collected.push(...res.data)
      }
      if (generation !== previewLoadGeneration) return
      const current = get().selection
      const chapterVerses = collected.filter(
        (verse) => verse.bookNumber === activeBook.bookNumber && verse.chapter === activeChapter
      )
      set({
        chapterVerses,
        selectionVerses: collected,
        loadedVerses: filterVerses(collected, current.segments),
        selection: { ...current, translationId },
        loading: false
      })
    } catch (err) {
      if (generation !== previewLoadGeneration) return
      console.error('Failed to load verses range:', err)
      set({ chapterVerses: [], selectionVerses: [], loadedVerses: [], loading: false })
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
    set({ recents: readScriptureRecents(projectId) })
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
    writeScriptureRecents(projectId, updated)
  },

  clearRecents: (projectId) => {
    set({ recents: [] })
    removeScriptureRecents(projectId)
  }
}))
