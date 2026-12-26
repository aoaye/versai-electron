import { create } from 'zustand'
import type {
  ProjectSlide,
  FavoriteScriptureInfo,
  HydratedCanonicalRef,
  ScriptureBookInfo,
  ScriptureSelection,
  ScriptureSearchHit,
  ScriptureVerseInfo,
  VerseAnchor,
  VerseSegment
} from '../../../shared/types'
import { shouldFetchSecondaryVerses } from '../../../shared/translationSelection'
import type { RetrievalSensitivity } from '../../../shared/retrieval/sensitivity'
import { sensitivityOverrides } from '../../../shared/retrieval/sensitivity'
import { resolveSearchTranslationIds } from '../../../shared/retrieval/searchCorpus'
import {
  applyPointerGesture,
  expandWholeChapter,
  filterVerses,
  normalizeSegments,
  replaceWithRange,
  selectionCursorsFromSegments,
  favoriteSegmentsFromInfo,
  formatReference,
  type PointerMods
} from '../../../shared/scriptureReference'
import {
  readScriptureRecents,
  writeScriptureRecents,
  removeScriptureRecents
} from '../storage/localPreferences'
import { segmentsFromLegacyRange } from '../../../shared/scriptureReference'
import { useBibleStore } from './bibleStore'
import { useSettingsStore } from './settingsStore'

let navigationGeneration = 0
export function scriptureNavigationVersion(): number {
  return navigationGeneration
}

let previewLoadGeneration = 0
let bookLoadGeneration = 0
let retrievalSearchGeneration = 0

/** Default v1 semantic tier (AI-01 / AI-18 bundled bge-small-en). */
export const DEFAULT_SEMANTIC_MODEL_ID = 'balanced-arctic-embed-s'

export function emptyScriptureSelection(translationId = ''): ScriptureSelection {
  return { translationId, segments: [] }
}

function selectionReset(
  translationId = ''
): Pick<
  ScriptureState,
  | 'selection'
  | 'externalPreviewSlides'
  | 'externalPreviewSegments'
  | 'selectionAnchor'
  | 'selectionFocus'
  | 'loadedVerses'
  | 'loadedSecondaryVerses'
  | 'selectionVerses'
> {
  return {
    selection: emptyScriptureSelection(translationId),
    externalPreviewSlides: null,
    externalPreviewSegments: null,
    selectionAnchor: null,
    selectionFocus: null,
    loadedVerses: [],
    loadedSecondaryVerses: [],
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

function versesInChapter(
  verses: ScriptureVerseInfo[],
  bookNumber: number,
  chapter: number
): ScriptureVerseInfo[] {
  return verses.filter((verse) => verse.bookNumber === bookNumber && verse.chapter === chapter)
}

function sameVerseIds(left: ScriptureVerseInfo[], right: ScriptureVerseInfo[]): boolean {
  return left.length === right.length && left.every((verse, index) => verse.id === right[index]?.id)
}

export interface ScriptureState {
  books: ScriptureBookInfo[]
  activeBook: ScriptureBookInfo | null
  chaptersCount: number
  activeChapter: number | null
  versesCount: number
  selection: ScriptureSelection
  externalPreviewSlides: ProjectSlide[] | null
  externalPreviewSegments: VerseSegment[] | null
  selectionAnchor: VerseAnchor | null
  selectionFocus: VerseAnchor | null
  chapterVerses: ScriptureVerseInfo[]
  bookVerses: ScriptureVerseInfo[]
  bookVersesLoading: boolean
  pendingBrowseChapter: number | null
  selectionVerses: ScriptureVerseInfo[]
  loadedVerses: ScriptureVerseInfo[]
  loadedSecondaryVerses: ScriptureVerseInfo[]
  searchResults: ScriptureSearchHit[]
  retrievalResults: HydratedCanonicalRef[]
  retrievalPartialSemantic: boolean
  retrievalSearchError: string | null
  retrievalSemanticCorpusId: string | null
  retrievalSemanticAvailable: boolean | null
  retrievalPreparing: boolean
  retrievalPrepareStatus: string | null
  retrievalSensitivity: RetrievalSensitivity
  retrievalProfileVersion: string | null
  favorites: FavoriteScriptureInfo[]
  recents: FavoriteScriptureInfo[]
  loading: boolean
  searchQuery: string
  lastSearchBackend: 'retrieval' | 'like'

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
  setSelection: (
    segments: VerseSegment[],
    translationId?: string,
    secondaryTranslationId?: string | null
  ) => void
  applyScriptureSelection: (
    selection: ScriptureSelection,
    externalPreviewSlides?: ProjectSlide[] | null
  ) => Promise<void>
  applyVersePointer: (
    bookNumber: number,
    bookName: string,
    chapter: number,
    verse: number,
    mods: PointerMods
  ) => void
  moveSelectionFocus: (chapter: number, verse: number) => void
  selectAllInChapter: () => void
  clearSelection: () => void
  loadBookVerses: (translationId: string, bookNumber: number) => Promise<void>
  clearBookVerses: () => void
  setBrowseChapter: (chapter: number) => void
  consumePendingBrowseChapter: () => void
  loadPreviewVerses: (translationId: string) => Promise<void>
  performSearch: (translationId: string, query: string) => Promise<void>
  performRetrievalSearch: (translationId: string, query: string) => Promise<void>
  setRetrievalSensitivity: (sensitivity: RetrievalSensitivity) => void
  refreshRetrievalAvailability: () => Promise<void>
  prepareSemanticSearch: (modelId?: string) => Promise<void>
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
  externalPreviewSlides: null,
  externalPreviewSegments: null,
  selectionAnchor: null,
  selectionFocus: null,
  chapterVerses: [],
  bookVerses: [],
  bookVersesLoading: false,
  pendingBrowseChapter: null,
  selectionVerses: [],
  loadedVerses: [],
  loadedSecondaryVerses: [],
  searchResults: [],
  retrievalResults: [],
  retrievalPartialSemantic: false,
  retrievalSearchError: null,
  retrievalSemanticCorpusId: null,
  retrievalSemanticAvailable: null,
  retrievalPreparing: false,
  retrievalPrepareStatus: null,
  retrievalSensitivity: 'normal',
  retrievalProfileVersion: null,
  favorites: [],
  recents: [],
  loading: false,
  searchQuery: '',
  lastSearchBackend: 'retrieval',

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
    const generation = ++navigationGeneration
    const keepSelection = options?.preserveSelection === true
    if (!book) {
      previewLoadGeneration++
      bookLoadGeneration += 1
      set({
        loading: false,
        activeBook: null,
        chaptersCount: 0,
        activeChapter: null,
        versesCount: 0,
        chapterVerses: [],
        bookVerses: [],
        bookVersesLoading: false,
        pendingBrowseChapter: null,
        ...(keepSelection ? {} : selectionReset(translationId))
      })
      return
    }

    try {
      const res = await window.api.bible.getChaptersCount(translationId, book.bookNumber)
      if (generation !== navigationGeneration) return
      previewLoadGeneration++
      const count = res.success ? (res.data ?? 0) : 0
      // The continuous viewer stays mounted when the active book is clicked again.
      const current = get()
      const retainBook =
        current.activeBook?.bookNumber === book.bookNumber &&
        current.selection.translationId === translationId
      if (!retainBook) bookLoadGeneration += 1
      set({
        loading: false,
        activeBook: book,
        chaptersCount: count,
        activeChapter: null,
        versesCount: 0,
        chapterVerses: [],
        bookVerses: retainBook ? current.bookVerses : [],
        bookVersesLoading: retainBook && current.bookVersesLoading,
        pendingBrowseChapter: null,
        ...(keepSelection ? {} : selectionReset(translationId))
      })
    } catch (err) {
      console.error('Failed to get chapters count:', err)
    }
  },

  selectChapter: async (translationId, chapter, options) => {
    const generation = ++navigationGeneration
    const keepSelection = options?.preserveSelection === true
    const { activeBook, bookVerses } = get()
    if (!activeBook || !chapter) {
      previewLoadGeneration++
      set({
        loading: false,
        activeChapter: null,
        versesCount: 0,
        chapterVerses: [],
        pendingBrowseChapter: null,
        ...(keepSelection ? {} : selectionReset(translationId))
      })
      return
    }

    const cached = versesInChapter(bookVerses, activeBook.bookNumber, chapter)
    if (cached.length > 0) {
      previewLoadGeneration++
      set({
        loading: false,
        activeChapter: chapter,
        versesCount: cached.length,
        chapterVerses: cached,
        pendingBrowseChapter: chapter,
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
      if (generation !== navigationGeneration) return
      previewLoadGeneration++
      const count = res.success ? (res.data ?? 0) : 0
      set({
        activeChapter: chapter,
        loading: false,
        versesCount: count,
        chapterVerses: [],
        pendingBrowseChapter: chapter,
        ...(keepSelection ? {} : selectionReset(translationId))
      })
    } catch (err) {
      console.error('Failed to get verses count:', err)
    }
  },

  ensureBookAndChapter: async (translationId, book, chapter, options) => {
    if (get().activeBook?.bookNumber !== book.bookNumber) {
      const request = get().selectBook(translationId, book, options)
      const version = navigationGeneration
      await request
      if (version !== navigationGeneration || get().activeBook?.bookNumber !== book.bookNumber)
        return
    }
    if (get().activeChapter !== chapter) {
      await get().selectChapter(translationId, chapter, options)
    }
  },

  setSelection: (segments, translationId, secondaryTranslationId) => {
    navigationGeneration++
    previewLoadGeneration++
    set({ loading: false, externalPreviewSlides: null, externalPreviewSegments: null })
    const { selectionVerses, chapterVerses, bookVerses, selection, versesCount } = get()
    const next: ScriptureSelection = {
      translationId: translationId ?? selection.translationId,
      ...(secondaryTranslationId !== undefined
        ? { secondaryTranslationId }
        : selection.secondaryTranslationId !== undefined
          ? { secondaryTranslationId: selection.secondaryTranslationId }
          : {}),
      segments
    }
    const cursors = selectionCursorsFromSegments(segments, versesCount)
    const versePool =
      bookVerses.length > 0
        ? bookVerses
        : selectionVerses.length > 0
          ? selectionVerses
          : chapterVerses
    set({
      selection: next,
      selectionAnchor: cursors.anchor,
      selectionFocus: cursors.focus,
      loadedVerses: loadedFromSelection(versePool, segments)
    })
  },

  applyScriptureSelection: async (selection, externalPreviewSlides = null) => {
    // Change the visible location and selection together, before mounting the viewer.
    const generation = ++navigationGeneration
    previewLoadGeneration++
    const first = selection.segments[0]
    const state = get()
    // A repeat visit to the same Agenda item must also reveal its first verse.
    if (externalPreviewSlides) selection = { ...selection, segments: [...selection.segments] }
    const externalPreviewSegments = externalPreviewSlides ? selection.segments : null
    if (!first) {
      bookLoadGeneration++
      set({
        activeBook: null,
        activeChapter: null,
        chaptersCount: 0,
        versesCount: 0,
        chapterVerses: [],
        bookVerses: [],
        bookVersesLoading: false,
        pendingBrowseChapter: null,
        ...selectionReset(selection.translationId),
        selection,
        externalPreviewSlides,
        externalPreviewSegments,
        loading: false
      })
      return
    }
    const book = state.books.find((entry) => entry.bookNumber === first.bookNumber) ?? {
      bookNumber: first.bookNumber,
      bookName: first.bookName,
      bookAbbreviation: first.bookName.substring(0, 3)
    }
    const sameBook =
      state.activeBook?.bookNumber === book.bookNumber &&
      state.selection.translationId === selection.translationId
    if (!sameBook) bookLoadGeneration++
    const cached =
      sameBook && state.bookVerses[0]?.translationId === selection.translationId
        ? state.bookVerses
        : []
    const chapterVerses = versesInChapter(cached, book.bookNumber, first.chapter)
    const count =
      chapterVerses.length ||
      (sameBook && state.activeChapter === first.chapter ? state.versesCount : 0)
    const cursors = selectionCursorsFromSegments(selection.segments, count)
    set({
      activeBook: sameBook ? state.activeBook : book,
      activeChapter: first.chapter,
      chaptersCount: sameBook ? state.chaptersCount : 0,
      versesCount: count,
      bookVerses: cached,
      bookVersesLoading: sameBook && state.bookVersesLoading,
      chapterVerses,
      pendingBrowseChapter: first.chapter,
      selection,
      externalPreviewSlides,
      externalPreviewSegments,
      selectionAnchor: cursors.anchor,
      selectionFocus: cursors.focus,
      selectionVerses: [],
      loadedVerses: [],
      loadedSecondaryVerses: [],
      loading: false
    })
    if (!selection.translationId) return
    const preview = get().loadPreviewVerses(selection.translationId)
    try {
      const [chapters, verses] = await Promise.all([
        sameBook && state.chaptersCount
          ? null
          : window.api.bible.getChaptersCount(selection.translationId, book.bookNumber),
        count
          ? null
          : window.api.bible.getVersesCount(selection.translationId, book.bookNumber, first.chapter)
      ])
      if (generation === navigationGeneration && get().activeChapter === first.chapter) {
        const versesCount = verses?.success ? (verses.data ?? count) : count
        set({
          chaptersCount: chapters?.success ? (chapters.data ?? 0) : get().chaptersCount,
          versesCount,
          selectionFocus: selectionCursorsFromSegments(selection.segments, versesCount).focus
        })
      }
    } catch (err) {
      console.error('Failed to load scripture counts:', err)
    }
    await preview
  },

  applyVersePointer: (bookNumber, bookName, chapter, verse, mods) => {
    navigationGeneration++
    previewLoadGeneration++
    set({ loading: false, externalPreviewSlides: null, externalPreviewSegments: null })
    const { selection, selectionAnchor, selectionVerses, chapterVerses, bookVerses, versesCount } =
      get()
    const chapterVerseCount = versesInChapter(bookVerses, bookNumber, chapter).length || versesCount
    const next = applyPointerGesture(
      expandWholeChapter(selection.segments, bookNumber, bookName, chapter, chapterVerseCount),
      selectionAnchor,
      bookNumber,
      bookName,
      chapter,
      verse,
      mods,
      bookVerses.length > 0 ? bookVerses : undefined
    )
    const versePool =
      bookVerses.length > 0
        ? bookVerses
        : selectionVerses.length > 0
          ? selectionVerses
          : chapterVerses
    set({
      selection: { ...selection, segments: next.segments },
      selectionAnchor: next.anchor,
      selectionFocus: { bookNumber, chapter, verse },
      loadedVerses: loadedFromSelection(versePool, next.segments)
    })
  },

  moveSelectionFocus: (chapter, verse) => {
    const { activeBook, bookVerses, versesCount, activeChapter } = get()
    if (!activeBook || chapter < 1) return
    const max =
      versesInChapter(bookVerses, activeBook.bookNumber, chapter).length ||
      (chapter === activeChapter ? versesCount : 0)
    if (max < 1) return
    const next = Math.min(max, Math.max(1, verse))
    set({
      selectionFocus: {
        bookNumber: activeBook.bookNumber,
        chapter,
        verse: next
      }
    })
  },

  selectAllInChapter: () => {
    navigationGeneration++
    previewLoadGeneration++
    set({ loading: false, externalPreviewSlides: null, externalPreviewSegments: null })
    const {
      activeBook,
      activeChapter,
      versesCount,
      selection,
      selectionVerses,
      chapterVerses,
      bookVerses
    } = get()
    if (!activeBook || !activeChapter || versesCount < 1) return
    const others = selection.segments.filter(
      (segment) => segment.bookNumber !== activeBook.bookNumber || segment.chapter !== activeChapter
    )
    const segments = normalizeSegments([
      ...others,
      ...replaceWithRange(activeBook.bookNumber, activeBook.bookName, activeChapter, 1, versesCount)
    ])
    const versePool =
      bookVerses.length > 0
        ? bookVerses
        : selectionVerses.length > 0
          ? selectionVerses
          : chapterVerses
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
    navigationGeneration++
    previewLoadGeneration++
    set({ loading: false, externalPreviewSlides: null, externalPreviewSegments: null })
    const { selection } = get()
    set({
      selection: emptyScriptureSelection(selection.translationId),
      selectionAnchor: null,
      selectionFocus: null,
      loadedVerses: [],
      loadedSecondaryVerses: []
    })
  },

  loadBookVerses: async (translationId, bookNumber) => {
    const generation = ++bookLoadGeneration
    try {
      const existing = get().bookVerses[0]
      const sameBook =
        existing?.translationId === translationId && existing?.bookNumber === bookNumber
      set({
        bookVersesLoading: true,
        ...(sameBook ? {} : { bookVerses: [] })
      })
      const res = await window.api.bible.getVersesByBook(translationId, bookNumber)
      if (generation !== bookLoadGeneration) return
      const { activeChapter, pendingBrowseChapter } = get()
      set({
        bookVerses: res.success && res.data ? res.data : [],
        bookVersesLoading: false,
        pendingBrowseChapter: pendingBrowseChapter ?? activeChapter
      })
    } catch (err) {
      if (generation !== bookLoadGeneration) return
      console.error('Failed to load book verses:', err)
      set({ bookVerses: [], bookVersesLoading: false })
    }
  },

  clearBookVerses: () => {
    bookLoadGeneration += 1
    set({ bookVerses: [], bookVersesLoading: false, pendingBrowseChapter: null })
  },

  setBrowseChapter: (chapter) => {
    const { activeBook, activeChapter, bookVerses } = get()
    if (!activeBook || chapter === activeChapter) return
    const count = versesInChapter(bookVerses, activeBook.bookNumber, chapter).length
    if (count < 1) return
    set({ activeChapter: chapter, versesCount: count })
  },

  consumePendingBrowseChapter: () => {
    if (get().pendingBrowseChapter == null) return
    set({ pendingBrowseChapter: null })
  },

  loadPreviewVerses: (translationId) => {
    const { activeBook, activeChapter, selection } = get()
    const secondary = useSettingsStore.getState().secondaryTranslationId
    if (
      pendingPreview &&
      pendingPreview.generation === previewLoadGeneration &&
      pendingPreview.segments === selection.segments &&
      pendingPreview.book === activeBook &&
      pendingPreview.chapter === activeChapter &&
      pendingPreview.translationId === translationId &&
      pendingPreview.secondary === secondary
    )
      return pendingPreview.promise
    const promise = loadPreview(translationId, get, set).finally(() => {
      if (pendingPreview?.promise === promise) pendingPreview = null
    })
    pendingPreview = {
      generation: previewLoadGeneration,
      segments: selection.segments,
      book: activeBook,
      chapter: activeChapter,
      translationId,
      secondary,
      promise
    }
    return promise
  },

  performSearch: async (translationId, query) => {
    const generation = ++retrievalSearchGeneration
    if (!query.trim()) {
      set({
        loading: false,
        searchQuery: '',
        searchResults: [],
        retrievalResults: [],
        lastSearchBackend: 'like',
        retrievalSearchError: null,
        retrievalPartialSemantic: false
      })
      return
    }

    try {
      set({
        loading: true,
        searchQuery: query,
        lastSearchBackend: 'like',
        retrievalResults: [],
        retrievalSearchError: null,
        retrievalPartialSemantic: false
      })
      const res = await window.api.bible.search(translationId, query)
      if (generation !== retrievalSearchGeneration) return
      if (res.success && res.data) {
        const { secondaryTranslationId, outputs } = useSettingsStore.getState()
        const includeSecondary = shouldFetchSecondaryVerses(
          secondaryTranslationId,
          outputs ? Object.values(outputs) : undefined
        )
        let searchResults: ScriptureSearchHit[] = res.data
        if (includeSecondary && secondaryTranslationId) {
          const enriched = await window.api.bible.enrichSearchHitsWithSecondary(
            translationId,
            secondaryTranslationId,
            res.data
          )
          if (generation !== retrievalSearchGeneration) return
          if (enriched.success && enriched.data) {
            searchResults = enriched.data
          }
        }
        set({ searchResults, loading: false, retrievalResults: [] })
      } else {
        set({
          searchResults: [],
          loading: false,
          retrievalResults: [],
          retrievalSearchError: 'Substring search failed.'
        })
      }
    } catch (err) {
      if (generation !== retrievalSearchGeneration) return
      console.error('Failed to perform keyword search:', err)
      set({
        searchResults: [],
        loading: false,
        retrievalResults: [],
        retrievalSearchError: 'Substring search failed.'
      })
    }
  },

  performRetrievalSearch: async (translationId, query) => {
    const trimmed = query.trim()
    const generation = ++retrievalSearchGeneration
    if (!trimmed) {
      set({
        loading: false,
        searchQuery: '',
        retrievalResults: [],
        searchResults: [],
        retrievalPartialSemantic: false,
        retrievalSearchError: null,
        retrievalProfileVersion: null,
        lastSearchBackend: 'retrieval'
      })
      return
    }

    const { retrievalSensitivity } = get()
    const settings = useSettingsStore.getState()
    const overrides = sensitivityOverrides(retrievalSensitivity)
    const installed = useBibleStore.getState().installedBibles.map((t) => t.id)
    const searchTranslationIds = resolveSearchTranslationIds({
      mode: settings.searchCorpusMode ?? 'automatic',
      displayTranslationId: translationId,
      selectedIds: settings.searchTranslationIds,
      installedIds: installed.length > 0 ? installed : null
    })

    try {
      set({
        loading: true,
        searchQuery: trimmed,
        lastSearchBackend: 'retrieval',
        searchResults: [],
        retrievalSearchError: null
      })
      const res = await window.api.retrieval.search(trimmed, {
        searchTranslationIds,
        translationIds: searchTranslationIds,
        displayTranslationId: translationId,
        surface: 'manual',
        limit: overrides.limit,
        semanticK: overrides.semanticK
      })
      if (generation !== retrievalSearchGeneration) return
      if (!res.success || !res.data) {
        set({
          retrievalResults: [],
          loading: false,
          retrievalPartialSemantic: false,
          retrievalSearchError: 'Search failed. Try again or use substring fallback.',
          retrievalProfileVersion: null
        })
        return
      }

      const hydrate = await window.api.bible.hydrateCanonicalRefs(
        translationId,
        res.data.candidates.map((candidate) => ({
          canonicalVerseId: candidate.canonicalVerseId,
          spanEndVerseId: candidate.spanEndVerseId,
          score: candidate.score,
          sources: candidate.sources
        }))
      )
      if (generation !== retrievalSearchGeneration) return
      if (!hydrate.success || !hydrate.data) {
        set({
          retrievalResults: [],
          loading: false,
          retrievalPartialSemantic: res.data.partial.semantic,
          retrievalSearchError: 'Could not load verse text for results. Try substring fallback.',
          retrievalProfileVersion: res.data.profileVersion
        })
        return
      }
      if (res.data.candidates.length > 0 && hydrate.data.length === 0) {
        set({
          retrievalResults: [],
          loading: false,
          retrievalPartialSemantic: res.data.partial.semantic,
          retrievalSearchError:
            'Matches were found but could not be shown for this translation. Try substring fallback.',
          retrievalProfileVersion: res.data.profileVersion
        })
        return
      }
      set({
        retrievalResults: hydrate.data,
        retrievalPartialSemantic: res.data.partial.semantic,
        retrievalSearchError: null,
        retrievalProfileVersion: res.data.profileVersion,
        loading: false
      })
    } catch (err) {
      if (generation !== retrievalSearchGeneration) return
      console.error('Failed to perform retrieval search:', err)
      set({
        retrievalResults: [],
        loading: false,
        retrievalPartialSemantic: false,
        retrievalSearchError: 'Search failed. Try again or use substring fallback.'
      })
    }
  },

  setRetrievalSensitivity: (sensitivity) => {
    set({ retrievalSensitivity: sensitivity })
  },

  refreshRetrievalAvailability: async () => {
    try {
      const res = await window.api.retrieval.getModelStatus()
      if (!res.success || !res.data) {
        set({ retrievalSemanticAvailable: false, retrievalSemanticCorpusId: null })
        return
      }
      const active = res.data.models.find((model) => model.isActive)
      set({
        retrievalSemanticCorpusId: res.data.activeSemanticCorpusId ?? null,
        retrievalSemanticAvailable: Boolean(
          active?.modelInstalled && active.indexReady && res.data.activeSemanticCorpusId !== null
        )
      })
    } catch (err) {
      console.error('Failed to refresh retrieval availability:', err)
      set({ retrievalSemanticAvailable: false, retrievalSemanticCorpusId: null })
    }
  },

  prepareSemanticSearch: async (modelId = DEFAULT_SEMANTIC_MODEL_ID) => {
    if (get().retrievalPreparing) return
    set({
      retrievalPreparing: true,
      retrievalPrepareStatus: 'Preparing semantic search…',
      retrievalSearchError: null
    })
    try {
      const res = await window.api.retrieval.activateModel(modelId)
      if (!res.success) {
        const message = res.error?.message ?? 'Semantic search could not be prepared.'
        set({
          retrievalPreparing: false,
          retrievalPrepareStatus: null,
          retrievalSemanticAvailable: false,
          retrievalSearchError: message
        })
        return
      }
      await get().refreshRetrievalAvailability()
      set({
        retrievalPreparing: false,
        retrievalPrepareStatus: null
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Semantic search could not be prepared.'
      console.error('Failed to prepare semantic search:', err)
      set({
        retrievalPreparing: false,
        retrievalPrepareStatus: null,
        retrievalSemanticAvailable: false,
        retrievalSearchError: message
      })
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
    const { favorites, selection } = get()
    const segments =
      selection.segments.length > 0
        ? selection.segments
        : [
            {
              bookNumber,
              bookName,
              chapter,
              start: verseStart,
              end: verseEnd
            }
          ]
    const targetLabel = formatReference(segments)
    const existing = favorites.find(
      (favorite) => formatReference(favoriteSegmentsFromInfo(favorite)) === targetLabel
    )

    try {
      if (existing) {
        const res = await window.api.bible.deleteFavorite(existing.id)
        if (res.success) {
          set({ favorites: favorites.filter((f) => f.id !== existing.id) })
        }
      } else {
        const res = await window.api.bible.addFavorite(segments)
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
      segments: segmentsFromLegacyRange(bookNumber, bookName, chapter, verseStart, verseEnd),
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

// Apply, Library and Viewer can request the same passage during a single mount.
let pendingPreview: {
  generation: number
  segments: VerseSegment[]
  book: ScriptureBookInfo | null
  chapter: number | null
  translationId: string
  secondary: string | null
  promise: Promise<void>
} | null = null
async function loadPreview(
  translationId: string,
  get: () => ScriptureState,
  set: (patch: Partial<ScriptureState>) => void
): Promise<void> {
  const { activeBook, activeChapter, selection } = get()
  const cachedBook = get().bookVerses
  const bookVerses = cachedBook[0]?.translationId === translationId ? cachedBook : []
  if (!activeBook || !activeChapter) {
    set({ chapterVerses: [], selectionVerses: [], loadedVerses: [], loadedSecondaryVerses: [] })
    return
  }

  const bookCoversBrowse =
    versesInChapter(bookVerses, activeBook.bookNumber, activeChapter).length > 0
  const bookCoversSelection = selection.segments.every(
    (segment) => versesInChapter(bookVerses, segment.bookNumber, segment.chapter).length > 0
  )
  // Whole-book cache: keep loaded/selection verse identity stable while only the browse
  // chapter indicator moves. Prefacing collected with activeChapter reordered cross-chapter slides.
  if (bookCoversBrowse && bookCoversSelection) {
    previewLoadGeneration += 1
    const current = get().selection
    const nextChapterVerses = versesInChapter(bookVerses, activeBook.bookNumber, activeChapter)
    const nextLoaded = filterVerses(bookVerses, current.segments)
    const prev = get()
    set({
      chapterVerses: nextChapterVerses,
      selectionVerses: sameVerseIds(prev.selectionVerses, bookVerses)
        ? prev.selectionVerses
        : bookVerses,
      loadedVerses: sameVerseIds(prev.loadedVerses, nextLoaded) ? prev.loadedVerses : nextLoaded,
      selection: { ...current, translationId },
      loading: false
    })
    return
  }

  const chapterKeys = new Map<string, { bookNumber: number; chapter: number }>()
  for (const segment of selection.segments) {
    chapterKeys.set(`${segment.bookNumber}:${segment.chapter}`, {
      bookNumber: segment.bookNumber,
      chapter: segment.chapter
    })
  }
  chapterKeys.set(`${activeBook.bookNumber}:${activeChapter}`, {
    bookNumber: activeBook.bookNumber,
    chapter: activeChapter
  })

  const generation = ++previewLoadGeneration
  try {
    set({ loading: true })
    const activeSelection = get().selection
    if (activeSelection.segments.length > 0) {
      const { secondaryTranslationId, outputs } = useSettingsStore.getState()
      const includeSecondary = shouldFetchSecondaryVerses(
        activeSelection.secondaryTranslationId ?? secondaryTranslationId,
        outputs ? Object.values(outputs) : undefined
      )
      const res = await window.api.bible.resolveSelectionVerses(
        {
          ...activeSelection,
          translationId,
          secondaryTranslationId:
            activeSelection.secondaryTranslationId ?? secondaryTranslationId ?? null
        },
        { includeSecondary }
      )
      if (generation !== previewLoadGeneration) return
      const loadedVerses = res.success && res.data ? res.data.primary : []
      const loadedSecondaryVerses = res.success && res.data?.secondary ? res.data.secondary : []
      const latest = get()
      const currentBook = latest.activeBook
      const currentChapter = latest.activeChapter
      if (!currentBook || !currentChapter) {
        set({ loading: false })
        return
      }
      let chapterVerses = versesInChapter(bookVerses, currentBook.bookNumber, currentChapter)
      if (chapterVerses.length === 0) {
        const chapterRes = await window.api.bible.getVersesByRange(
          translationId,
          currentBook.bookNumber,
          currentChapter,
          null,
          null
        )
        if (generation !== previewLoadGeneration) return
        chapterVerses = chapterRes.success && chapterRes.data ? chapterRes.data : []
      }
      set({
        chapterVerses,
        // resolveSelectionVerses returns only the highlight. Keep neighbours selectable too.
        selectionVerses: chapterVerses.length
          ? [
              ...loadedVerses.filter(
                (v) => v.bookNumber !== currentBook.bookNumber || v.chapter !== currentChapter
              ),
              ...chapterVerses
            ].sort(
              (a, b) => a.bookNumber - b.bookNumber || a.chapter - b.chapter || a.verse - b.verse
            )
          : loadedVerses,
        loadedVerses,
        loadedSecondaryVerses,
        selection: {
          ...activeSelection,
          translationId,
          secondaryTranslationId:
            activeSelection.secondaryTranslationId ?? secondaryTranslationId ?? null
        },
        loading: false
      })
      return
    }

    const collected: ScriptureVerseInfo[] = []
    for (const target of chapterKeys.values()) {
      const cached = versesInChapter(bookVerses, target.bookNumber, target.chapter)
      if (cached.length > 0) {
        collected.push(...cached)
        continue
      }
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
    const latest = get()
    const currentBook = latest.activeBook
    const currentChapter = latest.activeChapter
    if (!currentBook || !currentChapter) {
      set({ loading: false })
      return
    }
    const current = latest.selection
    const chapterVerses = collected.filter(
      (verse) => verse.bookNumber === currentBook.bookNumber && verse.chapter === currentChapter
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
    set({
      chapterVerses: [],
      selectionVerses: [],
      loadedVerses: [],
      loadedSecondaryVerses: [],
      loading: false
    })
  }
}
