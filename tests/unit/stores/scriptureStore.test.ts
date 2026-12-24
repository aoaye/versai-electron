import { act } from 'react'
import {
  emptyScriptureSelection,
  useScriptureStore
} from '../../../src/renderer/src/stores/scriptureStore'
import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { formatReference } from '../../../src/shared/scriptureReference'
import {
  ScriptureBookInfo,
  ScriptureVerseInfo,
  FavoriteScriptureInfo
} from '../../../src/shared/types'

const mockGetBooks = jest.fn()
const mockGetChaptersCount = jest.fn()
const mockGetVersesCount = jest.fn()
const mockGetVersesByRange = jest.fn()
const mockGetVersesForSelection = jest.fn()
const mockResolveSelectionVerses = jest.fn()
const mockEnrichSearchHitsWithSecondary = jest.fn()
const mockGetVersesByBook = jest.fn()
const mockSearch = jest.fn()
const mockHydrateCanonicalRefs = jest.fn()
const mockRetrievalSearch = jest.fn()
const mockGetModelStatus = jest.fn()
const mockActivateModel = jest.fn()
const mockGetFavorites = jest.fn()
const mockAddFavorite = jest.fn()
const mockDeleteFavorite = jest.fn()

beforeAll(() => {
  global.window = {
    api: {
      bible: {
        getBooks: mockGetBooks,
        getChaptersCount: mockGetChaptersCount,
        getVersesCount: mockGetVersesCount,
        getVersesByRange: mockGetVersesByRange,
        getVersesForSelection: mockGetVersesForSelection,
        resolveSelectionVerses: mockResolveSelectionVerses,
        enrichSearchHitsWithSecondary: mockEnrichSearchHitsWithSecondary,
        getVersesByBook: mockGetVersesByBook,
        search: mockSearch,
        hydrateCanonicalRefs: mockHydrateCanonicalRefs,
        getFavorites: mockGetFavorites,
        addFavorite: mockAddFavorite,
        deleteFavorite: mockDeleteFavorite
      },
      retrieval: {
        search: mockRetrievalSearch,
        getModelStatus: mockGetModelStatus,
        activateModel: mockActivateModel
      }
    }
  } as unknown as Window & typeof globalThis

  // Mock localStorage
  const localStorageMock = (() => {
    let store: Record<string, string> = {}
    return {
      getItem: (key: string) => store[key] || null,
      setItem: (key: string, value: string) => {
        store[key] = value.toString()
      },
      removeItem: (key: string) => {
        delete store[key]
      },
      clear: () => {
        store = {}
      }
    }
  })()
  Object.defineProperty(global, 'localStorage', { value: localStorageMock })
})

describe('ScriptureStore', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    localStorage.clear()

    // Reset Zustand store state
    act(() => {
      useScriptureStore.setState({
        books: [],
        activeBook: null,
        chaptersCount: 0,
        activeChapter: null,
        versesCount: 0,
        selection: emptyScriptureSelection(),
        selectionAnchor: null,
        selectionFocus: null,
        chapterVerses: [],
        bookVerses: [],
        bookVersesLoading: false,
        pendingBrowseChapter: null,
        selectionVerses: [],
        loadedVerses: [],
        searchResults: [],
        retrievalResults: [],
        retrievalPartialSemantic: false,
        retrievalSearchError: null,
        retrievalSemanticAvailable: null,
        retrievalSensitivity: 'normal',
        retrievalProfileVersion: null,
        favorites: [],
        recents: [],
        loading: false,
        searchQuery: '',
        lastSearchBackend: 'retrieval'
      })
    })
  })

  it('fetches books for a translation', async () => {
    const mockBooks: ScriptureBookInfo[] = [
      { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' },
      { bookNumber: 2, bookName: 'Exodus', bookAbbreviation: 'Exo' }
    ]
    mockGetBooks.mockResolvedValueOnce({ success: true, data: mockBooks })

    await act(async () => {
      await useScriptureStore.getState().fetchBooks('KJV')
    })

    expect(mockGetBooks).toHaveBeenCalledWith('KJV')
    expect(useScriptureStore.getState().books).toEqual(mockBooks)
  })

  it('selects a book and loads its chapter count', async () => {
    const book: ScriptureBookInfo = { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' }
    mockGetChaptersCount.mockResolvedValueOnce({ success: true, data: 50 })

    await act(async () => {
      await useScriptureStore.getState().selectBook('KJV', book)
    })

    expect(mockGetChaptersCount).toHaveBeenCalledWith('KJV', 1)
    expect(useScriptureStore.getState().activeBook).toEqual(book)
    expect(useScriptureStore.getState().chaptersCount).toBe(50)
  })

  it('selects a chapter and loads its verse count', async () => {
    // Setup active book first
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' }
      })
    })

    mockGetVersesCount.mockResolvedValueOnce({ success: true, data: 31 })

    await act(async () => {
      await useScriptureStore.getState().selectChapter('KJV', 1)
    })

    expect(mockGetVersesCount).toHaveBeenCalledWith('KJV', 1, 1)
    expect(useScriptureStore.getState().activeChapter).toBe(1)
    expect(useScriptureStore.getState().versesCount).toBe(31)
    expect(useScriptureStore.getState().selection.segments).toEqual([])
    expect(useScriptureStore.getState().selectionAnchor).toBeNull()
  })

  it('clears selection and anchor when switching books', async () => {
    const book: ScriptureBookInfo = { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' }
    mockGetChaptersCount.mockResolvedValueOnce({ success: true, data: 50 })
    act(() => {
      useScriptureStore.setState({
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 1, bookName: 'Genesis', chapter: 1, start: 1, end: 3 }]
        },
        selectionAnchor: { bookNumber: 1, chapter: 1, verse: 1 }
      })
    })
    await act(async () => {
      await useScriptureStore.getState().selectBook('KJV', book)
    })
    expect(useScriptureStore.getState().selection.segments).toEqual([])
    expect(useScriptureStore.getState().selectionAnchor).toBeNull()
    expect(useScriptureStore.getState().loadedVerses).toEqual([])
  })

  it('loads the full chapter then filters preview verses by selection', async () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' },
        activeChapter: 1,
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 1, bookName: 'Genesis', chapter: 1, start: 1, end: 3 }]
        }
      })
    })

    const mockVerses: ScriptureVerseInfo[] = [
      {
        id: '1',
        translationId: 'KJV',
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chapter: 1,
        verse: 1,
        text: 'In the beginning...'
      },
      {
        id: '2',
        translationId: 'KJV',
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chapter: 1,
        verse: 2,
        text: 'And the earth...'
      },
      {
        id: '3',
        translationId: 'KJV',
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chapter: 1,
        verse: 3,
        text: 'And God said...'
      },
      {
        id: '4',
        translationId: 'KJV',
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chapter: 1,
        verse: 4,
        text: 'And God saw...'
      }
    ]
    mockResolveSelectionVerses.mockResolvedValue({
      success: true,
      data: { primary: mockVerses.slice(0, 3) }
    })
    mockGetVersesByRange.mockResolvedValue({ success: true, data: mockVerses })

    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })

    expect(mockResolveSelectionVerses).toHaveBeenCalledWith(
      expect.objectContaining({
        translationId: 'KJV',
        segments: [{ bookNumber: 1, bookName: 'Genesis', chapter: 1, start: 1, end: 3 }]
      }),
      expect.objectContaining({ includeSecondary: expect.any(Boolean) })
    )
    expect(mockGetVersesByRange).toHaveBeenCalledWith('KJV', 1, 1, null, null)
    expect(useScriptureStore.getState().chapterVerses).toHaveLength(4)
    expect(useScriptureStore.getState().loadedVerses.map((v) => v.verse)).toEqual([1, 2, 3])
  })

  it('performs a keyword search', async () => {
    const mockResults: ScriptureVerseInfo[] = [
      {
        id: '1',
        translationId: 'KJV',
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chapter: 1,
        verse: 3,
        text: 'And God said, Let there be light: and there was light.'
      }
    ]
    mockSearch.mockResolvedValueOnce({ success: true, data: mockResults })

    await act(async () => {
      await useScriptureStore.getState().performSearch('KJV', 'light')
    })

    expect(mockSearch).toHaveBeenCalledWith('KJV', 'light')
    expect(useScriptureStore.getState().searchResults).toEqual(mockResults)
    expect(useScriptureStore.getState().searchQuery).toBe('light')
  })

  it('applyScriptureSelection restores a legacy range without segments', async () => {
    mockResolveSelectionVerses.mockResolvedValue({
      success: true,
      data: {
        primary: [
          {
            id: '1',
            translationId: 'KJV',
            bookNumber: 43,
            bookName: 'John',
            bookAbbreviation: 'Jhn',
            chapter: 3,
            verse: 16,
            text: 'For God so loved'
          },
          {
            id: '2',
            translationId: 'KJV',
            bookNumber: 43,
            bookName: 'John',
            bookAbbreviation: 'Jhn',
            chapter: 3,
            verse: 17,
            text: 'For God sent not'
          }
        ]
      }
    })
    act(() => {
      useScriptureStore.setState({
        books: [{ bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jhn' }],
        activeBook: { bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jhn' },
        activeChapter: 3,
        chaptersCount: 21,
        versesCount: 16
      })
    })
    await act(async () => {
      await useScriptureStore.getState().applyScriptureSelection({
        translationId: 'KJV',
        segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 17 }]
      })
    })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 17 }
    ])
    expect(useScriptureStore.getState().loadedVerses.map((v) => v.verse)).toEqual([16, 17])
  })

  it('ctrl-toggles a hole out of a whole-chapter selection', () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 19, bookName: 'Psalm', bookAbbreviation: 'Psa' },
        activeChapter: 23,
        versesCount: 6,
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 19, bookName: 'Psalm', chapter: 23 }]
        }
      })
      useScriptureStore.getState().applyVersePointer(19, 'Psalm', 23, 3, {
        shift: false,
        ctrl: true
      })
    })
    expect(formatReference(useScriptureStore.getState().selection.segments)).toBe(
      'Psalm 23:1-2,4-6'
    )
  })

  it('toggles favorite scripture (adds if not exists, deletes if exists)', async () => {
    const mockFavs: FavoriteScriptureInfo[] = [
      {
        id: 'f-1',
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verseStart: 1,
        verseEnd: 1,
        segments: [{ bookNumber: 1, bookName: 'Genesis', chapter: 1, start: 1, end: 1 }],
        createdAt: new Date()
      }
    ]

    act(() => {
      useScriptureStore.setState({ favorites: mockFavs })
    })

    // Toggle existing favorite -> should call delete
    mockDeleteFavorite.mockResolvedValueOnce({ success: true })
    await act(async () => {
      await useScriptureStore.getState().toggleFavorite(1, 'Genesis', 1, 1, 1)
    })
    expect(mockDeleteFavorite).toHaveBeenCalledWith('f-1')
    expect(useScriptureStore.getState().favorites).toHaveLength(0)

    // Toggle new favorite -> should call add
    const addedFav: FavoriteScriptureInfo = {
      id: 'f-2',
      bookNumber: 19,
      bookName: 'Psalms',
      chapter: 23,
      verseStart: 1,
      verseEnd: 6,
      segments: [{ bookNumber: 19, bookName: 'Psalms', chapter: 23, start: 1, end: 6 }],
      createdAt: new Date()
    }
    mockAddFavorite.mockResolvedValueOnce({ success: true, data: addedFav })
    await act(async () => {
      await useScriptureStore.getState().toggleFavorite(19, 'Psalms', 23, 1, 6)
    })
    expect(mockAddFavorite).toHaveBeenCalledWith([
      { bookNumber: 19, bookName: 'Psalms', chapter: 23, start: 1, end: 6 }
    ])
    expect(useScriptureStore.getState().favorites).toContainEqual(addedFav)
  })

  it('manages recents in localStorage keyed by project ID', () => {
    const projectId = 'project-1'

    // Add recent scripture
    act(() => {
      useScriptureStore.getState().addRecentScripture(projectId, 43, 'John', 3, 16, 16)
    })

    const recents = useScriptureStore.getState().recents
    expect(recents).toHaveLength(1)
    expect(recents[0].bookName).toBe('John')
    expect(recents[0].chapter).toBe(3)
    expect(recents[0].verseStart).toBe(16)

    // Verify localStorage persistence
    const saved = localStorage.getItem(`recents-scriptures-${projectId}`)
    expect(saved).not.toBeNull()
    expect(JSON.parse(saved!)[0].bookName).toBe('John')

    // Load recents for project
    act(() => {
      useScriptureStore.setState({ recents: [] })
      useScriptureStore.getState().loadRecentsForProject(projectId)
    })
    expect(useScriptureStore.getState().recents).toHaveLength(1)
    expect(useScriptureStore.getState().recents[0].bookName).toBe('John')

    // Clear recents
    act(() => {
      useScriptureStore.getState().clearRecents(projectId)
    })
    expect(useScriptureStore.getState().recents).toHaveLength(0)
    expect(localStorage.getItem(`recents-scriptures-${projectId}`)).toBeNull()
  })

  it('applies explorer pointer grammar including a backward shift-extend', () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 43
      })
    })
    useScriptureStore
      .getState()
      .applyVersePointer(11, '1 Kings', 11, 4, { shift: false, ctrl: false })
    useScriptureStore
      .getState()
      .applyVersePointer(11, '1 Kings', 11, 2, { shift: true, ctrl: false })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 2, end: 4 }
    ])
  })

  it('splits a whole-chapter selection on ctrl-click using the chapter verse count', () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 19, bookName: 'Psalm', bookAbbreviation: 'Psa' },
        activeChapter: 23,
        versesCount: 6,
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 19, bookName: 'Psalm', chapter: 23 }]
        },
        selectionAnchor: { bookNumber: 19, chapter: 23, verse: 1 }
      })
    })
    useScriptureStore.getState().applyVersePointer(19, 'Psalm', 23, 4, { shift: false, ctrl: true })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 19, bookName: 'Psalm', chapter: 23, start: 1, end: 3 },
      { bookNumber: 19, bookName: 'Psalm', chapter: 23, start: 5, end: 6 }
    ])
  })

  it('selects a neighbour after promotion and clears stale rows on an unreadable saved item', async () => {
    const rows = [16, 17].map((verse) => ({
      translationId: 'WEB',
      id: String(verse),
      bookNumber: 43,
      chapter: 3,
      verse,
      bookName: 'John',
      text: String(verse)
    }))
    mockGetChaptersCount.mockResolvedValueOnce({ success: true, data: 21 })
    mockGetVersesCount.mockResolvedValueOnce({ success: true, data: 36 })
    mockGetVersesByRange.mockResolvedValueOnce({ success: true, data: rows })
    mockResolveSelectionVerses.mockResolvedValueOnce({
      success: true,
      data: { primary: [rows[0]] }
    })
    const { applyScriptureSelection, applyVersePointer } = useScriptureStore.getState()
    await applyScriptureSelection(
      {
        translationId: 'WEB',
        segments: [{ bookName: 'John', bookNumber: 43, chapter: 3, start: 16, end: 16 }]
      },
      true
    )
    applyVersePointer(43, 'John', 3, 17, { shift: false, ctrl: false })
    expect(useScriptureStore.getState().loadedVerses).toEqual([rows[1]])
    await applyScriptureSelection({ translationId: 'WEB', segments: [] }, true)
    expect(useScriptureStore.getState()).toMatchObject({
      activeBook: null,
      activeChapter: null,
      chapterVerses: [],
      loadedVerses: [],
      bookVerses: []
    })
  })

  it('does not let earlier book counts or verses revert a newer promotion', async () => {
    let counts!: () => void, verses!: () => void
    mockGetChaptersCount
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            counts = () => resolve({ success: true, data: 50 })
          })
      )
      .mockResolvedValueOnce({ success: true, data: 21 })
    mockGetVersesCount.mockResolvedValue({ success: true, data: 36 })
    mockResolveSelectionVerses
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            verses = () => resolve({ success: true, data: { primary: [{ bookNumber: 1 }] } })
          })
      )
      .mockResolvedValueOnce({ success: true, data: { primary: [{ bookNumber: 43 }] } })
    mockGetVersesByRange.mockResolvedValue({ success: true, data: [] })
    const apply = useScriptureStore.getState().applyScriptureSelection
    const first = apply(
      {
        translationId: 'WEB',
        segments: [{ bookName: 'Genesis', bookNumber: 1, chapter: 1, start: 1, end: 1 }]
      },
      true
    )
    const selection = {
      translationId: 'WEB',
      segments: [{ bookName: 'John', bookNumber: 43, chapter: 3, start: 16, end: 16 }]
    }
    await apply(selection, true)
    counts()
    verses()
    await first
    expect(useScriptureStore.getState()).toMatchObject({
      chaptersCount: 21,
      activeChapter: 3,
      activeBook: { bookNumber: 43 },
      loadedVerses: [{ bookNumber: 43 }],
      externalPreviewSegments: selection.segments
    })
  })

  it('sets the shift-click anchor when applying a scripture ref', async () => {
    const book: ScriptureBookInfo = { bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jhn' }
    mockGetChaptersCount.mockResolvedValueOnce({ success: true, data: 21 })
    mockGetVersesCount.mockResolvedValueOnce({ success: true, data: 36 })
    mockResolveSelectionVerses.mockResolvedValueOnce({ success: true, data: { primary: [] } })
    act(() => {
      useScriptureStore.setState({ books: [book] })
    })
    await act(async () => {
      await useScriptureStore.getState().applyScriptureSelection({
        translationId: 'KJV',
        segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
      })
    })
    expect(useScriptureStore.getState().selectionAnchor).toEqual({
      bookNumber: 43,
      chapter: 3,
      verse: 16
    })
    useScriptureStore.getState().applyVersePointer(43, 'John', 3, 18, { shift: true, ctrl: false })
    expect(useScriptureStore.getState().selection.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 18 }
    ])
  })

  it('keeps other chapters in loadedVerses after a pointer gesture in the active chapter', async () => {
    const john: ScriptureBookInfo = { bookNumber: 62, bookName: '1 John', bookAbbreviation: '1Jn' }
    const chapter2 = [1, 2, 3].map((verse) => ({
      id: `2-${verse}`,
      translationId: 'KJV',
      bookNumber: 62,
      bookName: '1 John',
      bookAbbreviation: '1Jn',
      chapter: 2,
      verse,
      text: `ch2 v${verse}`
    }))
    const chapter3 = [
      {
        id: '3-2',
        translationId: 'KJV',
        bookNumber: 62,
        bookName: '1 John',
        bookAbbreviation: '1Jn',
        chapter: 3,
        verse: 2,
        text: 'ch3 v2'
      }
    ]
    mockResolveSelectionVerses.mockResolvedValue({
      success: true,
      data: {
        primary: [...chapter2, ...chapter3]
      }
    })
    act(() => {
      useScriptureStore.setState({
        books: [john],
        activeBook: john,
        activeChapter: 2,
        chaptersCount: 5,
        versesCount: 29
      })
    })
    await act(async () => {
      await useScriptureStore.getState().applyScriptureSelection({
        translationId: 'KJV',
        segments: [
          { bookNumber: 62, bookName: '1 John', chapter: 2, start: 1, end: 3 },
          { bookNumber: 62, bookName: '1 John', chapter: 3, start: 2, end: 2 }
        ]
      })
    })
    expect(useScriptureStore.getState().loadedVerses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(
      ['2:1', '2:2', '2:3', '3:2']
    )

    act(() => {
      useScriptureStore.getState().applyVersePointer(62, '1 John', 2, 1, {
        shift: false,
        ctrl: true
      })
    })
    expect(formatReference(useScriptureStore.getState().selection.segments)).toBe(
      '1 John 2:2-3; 3:2'
    )
    expect(useScriptureStore.getState().loadedVerses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(
      ['2:2', '2:3', '3:2']
    )
  })

  it('shift-click replaces only the active chapter and keeps other chapters', () => {
    const chapter2 = [1, 2, 3, 4].map((verse) => ({
      id: `2-${verse}`,
      translationId: 'KJV',
      bookNumber: 62,
      bookName: '1 John',
      bookAbbreviation: '1Jn',
      chapter: 2,
      verse,
      text: `ch2 v${verse}`
    }))
    const chapter3 = [
      {
        id: '3-2',
        translationId: 'KJV',
        bookNumber: 62,
        bookName: '1 John',
        bookAbbreviation: '1Jn',
        chapter: 3,
        verse: 2,
        text: 'ch3 v2'
      }
    ]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 62, bookName: '1 John', bookAbbreviation: '1Jn' },
        activeChapter: 2,
        versesCount: 29,
        selection: {
          translationId: 'KJV',
          segments: [
            { bookNumber: 62, bookName: '1 John', chapter: 2, start: 1, end: 3 },
            { bookNumber: 62, bookName: '1 John', chapter: 3, start: 2, end: 2 }
          ]
        },
        selectionAnchor: { bookNumber: 62, chapter: 2, verse: 1 },
        selectionVerses: [...chapter2, ...chapter3],
        chapterVerses: chapter2,
        loadedVerses: [...chapter2.slice(0, 3), ...chapter3]
      })
      useScriptureStore.getState().applyVersePointer(62, '1 John', 2, 4, {
        shift: true,
        ctrl: false
      })
    })
    expect(formatReference(useScriptureStore.getState().selection.segments)).toBe(
      '1 John 2:1-4; 3:2'
    )
    expect(useScriptureStore.getState().loadedVerses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(
      ['2:1', '2:2', '2:3', '2:4', '3:2']
    )
  })

  it('discards a stale single-chapter preview load after a multi-chapter selection is applied', async () => {
    let releaseStale: (() => void) | undefined
    const staleGate = new Promise<void>((resolve) => {
      releaseStale = resolve
    })
    const chapter2 = [1, 2, 3].map((verse) => ({
      id: `2-${verse}`,
      translationId: 'KJV',
      bookNumber: 62,
      bookName: '1 John',
      bookAbbreviation: '1Jn',
      chapter: 2,
      verse,
      text: `ch2 v${verse}`
    }))
    const chapter3 = [
      {
        id: '3-2',
        translationId: 'KJV',
        bookNumber: 62,
        bookName: '1 John',
        bookAbbreviation: '1Jn',
        chapter: 3,
        verse: 2,
        text: 'ch3 v2'
      }
    ]
    mockGetVersesByRange.mockImplementation(async (_translation, _book, chapter) => {
      if (useScriptureStore.getState().selection.segments.length === 0) {
        await staleGate
        return { success: true, data: chapter2 }
      }
      return { success: true, data: chapter === 2 ? chapter2 : chapter === 3 ? chapter3 : [] }
    })
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 62, bookName: '1 John', bookAbbreviation: '1Jn' },
        activeChapter: 2,
        versesCount: 29,
        selection: emptyScriptureSelection('KJV')
      })
    })
    const stale = useScriptureStore.getState().loadPreviewVerses('KJV')
    act(() => {
      useScriptureStore.setState({
        selection: {
          translationId: 'KJV',
          segments: [
            { bookNumber: 62, bookName: '1 John', chapter: 2, start: 1, end: 3 },
            { bookNumber: 62, bookName: '1 John', chapter: 3, start: 2, end: 2 }
          ]
        }
      })
    })
    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })
    releaseStale?.()
    await stale
    expect(useScriptureStore.getState().loadedVerses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(
      ['2:1', '2:2', '2:3', '3:2']
    )
    expect(
      useScriptureStore.getState().selectionVerses.map((v) => `${v.chapter}:${v.verse}`)
    ).toEqual(['2:1', '2:2', '2:3', '3:2'])
  })

  it('selects a new book chapter even when the chapter number matches the previous book', async () => {
    const genesis: ScriptureBookInfo = {
      bookNumber: 1,
      bookName: 'Genesis',
      bookAbbreviation: 'Gen'
    }
    const john: ScriptureBookInfo = { bookNumber: 43, bookName: 'John', bookAbbreviation: 'Jhn' }
    mockGetChaptersCount.mockResolvedValue({ success: true, data: 21 })
    mockGetVersesCount.mockResolvedValue({ success: true, data: 36 })
    await act(async () => {
      await useScriptureStore.getState().selectBook('KJV', genesis)
      await useScriptureStore.getState().selectChapter('KJV', 3)
    })
    expect(useScriptureStore.getState().activeChapter).toBe(3)
    await act(async () => {
      await useScriptureStore.getState().ensureBookAndChapter('KJV', john, 3)
    })
    expect(useScriptureStore.getState().activeBook).toEqual(john)
    expect(useScriptureStore.getState().activeChapter).toBe(3)
  })

  it('selectAllInChapter expands 1…versesCount and keeps other chapters', () => {
    const chapter2 = [1, 2, 3, 4].map((verse) => ({
      id: `2-${verse}`,
      translationId: 'KJV',
      bookNumber: 62,
      bookName: '1 John',
      bookAbbreviation: '1Jn',
      chapter: 2,
      verse,
      text: `ch2 v${verse}`
    }))
    const chapter3 = [
      {
        id: '3-2',
        translationId: 'KJV',
        bookNumber: 62,
        bookName: '1 John',
        bookAbbreviation: '1Jn',
        chapter: 3,
        verse: 2,
        text: 'ch3 v2'
      }
    ]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 62, bookName: '1 John', bookAbbreviation: '1Jn' },
        activeChapter: 2,
        versesCount: 4,
        selection: {
          translationId: 'KJV',
          segments: [
            { bookNumber: 62, bookName: '1 John', chapter: 2, start: 1, end: 2 },
            { bookNumber: 62, bookName: '1 John', chapter: 3, start: 2, end: 2 }
          ]
        },
        selectionVerses: [...chapter2, ...chapter3],
        chapterVerses: chapter2
      })
      useScriptureStore.getState().selectAllInChapter()
    })
    expect(formatReference(useScriptureStore.getState().selection.segments)).toBe(
      '1 John 2:1-4; 3:2'
    )
    expect(useScriptureStore.getState().loadedVerses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(
      ['2:1', '2:2', '2:3', '2:4', '3:2']
    )
  })

  function kingsVerse(chapter: number, n: number): ScriptureVerseInfo {
    return {
      id: `KJV-11-${chapter}-${n}`,
      translationId: 'KJV',
      bookNumber: 11,
      bookName: '1 Kings',
      bookAbbreviation: '1Ki',
      chapter,
      verse: n,
      text: `${chapter}:${n}`
    }
  }

  it('loadPreviewVerses uses canonical fetch when a selection exists', async () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' },
        activeChapter: 1,
        versesCount: 4,
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 1, bookName: 'Genesis', chapter: 1, start: 1, end: 1 }]
        }
      })
    })
    mockResolveSelectionVerses.mockResolvedValueOnce({ success: true, data: { primary: [] } })
    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })
    expect(mockGetVersesByBook).not.toHaveBeenCalled()
    expect(mockResolveSelectionVerses).toHaveBeenCalled()
  })

  it('loads book verses without clearing the current selection', async () => {
    const segments = [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
    const bookVerses = [
      kingsVerse(11, 28),
      kingsVerse(11, 29),
      kingsVerse(12, 1),
      kingsVerse(12, 2),
      kingsVerse(12, 3)
    ]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 2,
        selection: { translationId: 'KJV', segments }
      })
    })
    mockGetVersesByBook.mockResolvedValueOnce({ success: true, data: bookVerses })
    await act(async () => {
      await useScriptureStore.getState().loadBookVerses('KJV', 11)
    })
    expect(mockGetVersesByBook).toHaveBeenCalledWith('KJV', 11)
    expect(useScriptureStore.getState().bookVerses).toEqual(bookVerses)
    expect(useScriptureStore.getState().selection.segments).toEqual(segments)
    expect(useScriptureStore.getState().pendingBrowseChapter).toBe(11)
  })

  it('clears book verses when loading a different translation', async () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        bookVerses: [kingsVerse(11, 28)]
      })
    })
    let resolveBook: (value: { success: boolean; data: ScriptureVerseInfo[] }) => void = () => {}
    mockGetVersesByBook.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveBook = resolve
        })
    )
    const load = useScriptureStore.getState().loadBookVerses('ESV', 11)
    expect(useScriptureStore.getState().bookVerses).toEqual([])
    expect(useScriptureStore.getState().bookVersesLoading).toBe(true)
    resolveBook({ success: true, data: [kingsVerse(11, 28)] })
    await act(async () => {
      await load
    })
  })

  it('shift-click across chapters from a book verse pool formats the spanned range', () => {
    const bookVerses = [
      kingsVerse(11, 28),
      kingsVerse(11, 29),
      kingsVerse(11, 30),
      kingsVerse(12, 1),
      kingsVerse(12, 2),
      kingsVerse(12, 3)
    ]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 30,
        bookVerses,
        selection: { translationId: 'KJV', segments: [] },
        selectionAnchor: null,
        selectionFocus: null
      })
      useScriptureStore.getState().applyVersePointer(11, '1 Kings', 11, 28, {
        shift: false,
        ctrl: false
      })
      useScriptureStore.getState().applyVersePointer(11, '1 Kings', 12, 3, {
        shift: true,
        ctrl: false
      })
    })
    expect(formatReference(useScriptureStore.getState().selection.segments)).toBe(
      '1 Kings 11:28-30; 12:1-3'
    )
  })

  it('setBrowseChapter updates the indicator without resetting selection', () => {
    const segments = [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 30,
        bookVerses: [kingsVerse(11, 28), kingsVerse(12, 1), kingsVerse(12, 2), kingsVerse(12, 3)],
        selection: { translationId: 'KJV', segments },
        selectionAnchor: { bookNumber: 11, chapter: 11, verse: 28 },
        selectionFocus: { bookNumber: 11, chapter: 11, verse: 28 }
      })
      useScriptureStore.getState().setBrowseChapter(12)
    })
    expect(useScriptureStore.getState().activeChapter).toBe(12)
    expect(useScriptureStore.getState().versesCount).toBe(3)
    expect(useScriptureStore.getState().selection.segments).toEqual(segments)
  })

  it('slices cached book verses instead of re-querying on preview load', async () => {
    const bookVerses = [kingsVerse(11, 28), kingsVerse(12, 1)]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 1,
        bookVerses,
        selection: {
          translationId: 'KJV',
          segments: [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
        }
      })
    })
    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })
    expect(mockGetVersesByRange).not.toHaveBeenCalled()
    expect(useScriptureStore.getState().chapterVerses).toEqual([bookVerses[0]])
    expect(useScriptureStore.getState().loading).toBe(false)
  })

  it('keeps loadedVerses identity when only the browse indicator chapter changes', async () => {
    const bookVerses = [kingsVerse(11, 28), kingsVerse(12, 1)]
    const segments = [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 1,
        bookVerses,
        selection: { translationId: 'KJV', segments },
        loadedVerses: [bookVerses[0]],
        selectionVerses: bookVerses,
        chapterVerses: [bookVerses[0]]
      })
    })
    const loadedBefore = useScriptureStore.getState().loadedVerses
    act(() => {
      useScriptureStore.getState().setBrowseChapter(12)
    })
    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })
    expect(useScriptureStore.getState().loadedVerses).toBe(loadedBefore)
    expect(useScriptureStore.getState().loading).toBe(false)
    expect(mockGetVersesByRange).not.toHaveBeenCalled()
  })

  it('keeps cross-chapter loadedVerses order when the browse indicator moves', async () => {
    const bookVerses = [
      kingsVerse(11, 28),
      kingsVerse(11, 29),
      kingsVerse(12, 1),
      kingsVerse(12, 2)
    ]
    const segments = [
      { bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 29 },
      { bookNumber: 11, bookName: '1 Kings', chapter: 12, start: 1, end: 2 }
    ]
    const loaded = [bookVerses[0], bookVerses[1], bookVerses[2], bookVerses[3]]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 2,
        bookVerses,
        selection: { translationId: 'KJV', segments },
        loadedVerses: loaded,
        selectionVerses: bookVerses,
        chapterVerses: [bookVerses[0], bookVerses[1]]
      })
    })
    const loadedBefore = useScriptureStore.getState().loadedVerses
    act(() => {
      useScriptureStore.getState().setBrowseChapter(12)
    })
    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })
    expect(useScriptureStore.getState().loadedVerses).toBe(loadedBefore)
    expect(useScriptureStore.getState().loadedVerses.map((v) => `${v.chapter}:${v.verse}`)).toEqual(
      ['11:28', '11:29', '12:1', '12:2']
    )
  })

  it('preserves selection when selecting a cached book chapter with preserveSelection', async () => {
    const segments = [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 1,
        bookVerses: [kingsVerse(11, 28), kingsVerse(12, 1)],
        selection: { translationId: 'KJV', segments }
      })
    })
    await act(async () => {
      await useScriptureStore.getState().selectChapter('KJV', 12, { preserveSelection: true })
    })
    expect(useScriptureStore.getState().activeChapter).toBe(12)
    expect(useScriptureStore.getState().pendingBrowseChapter).toBe(12)
    expect(useScriptureStore.getState().selection.segments).toEqual(segments)
    expect(mockGetVersesCount).not.toHaveBeenCalled()
  })

  it('resets selection on a normal chapter change even when book verses are still cached', async () => {
    const segments = [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 1,
        bookVerses: [kingsVerse(11, 28), kingsVerse(12, 1)],
        selection: { translationId: 'KJV', segments },
        selectionAnchor: { bookNumber: 11, chapter: 11, verse: 28 },
        selectionFocus: { bookNumber: 11, chapter: 11, verse: 28 },
        loadedVerses: [kingsVerse(11, 28)],
        selectionVerses: [kingsVerse(11, 28)]
      })
    })
    await act(async () => {
      await useScriptureStore.getState().selectChapter('KJV', 12)
    })
    expect(useScriptureStore.getState().activeChapter).toBe(12)
    expect(useScriptureStore.getState().selection.segments).toEqual([])
    expect(useScriptureStore.getState().chapterVerses).toEqual([kingsVerse(12, 1)])
    expect(mockGetVersesCount).not.toHaveBeenCalled()
  })

  it('preserves selection while a whole-book load is in flight', async () => {
    const segments = [{ bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 28, end: 28 }]
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 11, bookName: '1 Kings', bookAbbreviation: '1Ki' },
        activeChapter: 11,
        versesCount: 1,
        bookVerses: [],
        bookVersesLoading: true,
        selection: { translationId: 'KJV', segments }
      })
    })
    mockGetVersesCount.mockResolvedValueOnce({ success: true, data: 3 })
    await act(async () => {
      await useScriptureStore.getState().selectChapter('KJV', 12, {
        preserveSelection: true
      })
    })
    expect(useScriptureStore.getState().selection.segments).toEqual(segments)
    expect(useScriptureStore.getState().activeChapter).toBe(12)
  })

  it('clears a pending browse chapter when leaving the book list', () => {
    act(() => {
      useScriptureStore.setState({
        bookVerses: [kingsVerse(11, 28)],
        pendingBrowseChapter: 11
      })
      useScriptureStore.getState().clearBookVerses()
    })
    expect(useScriptureStore.getState().bookVerses).toEqual([])
    expect(useScriptureStore.getState().pendingBrowseChapter).toBeNull()
  })

  it('runs retrieval search, hydrates candidates, and records degraded semantic state', async () => {
    mockRetrievalSearch.mockResolvedValueOnce({
      success: true,
      data: {
        query: 'loved the world',
        profileVersion: 'v1.0.0',
        surface: 'manual',
        candidates: [
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 0.5,
            sources: ['lexical', 'semantic'],
            chunkIds: []
          }
        ],
        partial: { semantic: true, semanticOutcome: 'unavailable' }
      }
    })
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [
        {
          canonicalVerseId: 'JHN.3.16',
          spanEndVerseId: 'JHN.3.16',
          bookNumber: 43,
          bookName: 'John',
          bookAbbreviation: 'Jhn',
          chapter: 3,
          verseStart: 16,
          verseEnd: 16,
          text: 'For God so loved the world',
          score: 0.5,
          sources: ['lexical', 'semantic']
        }
      ]
    })

    await act(async () => {
      await useScriptureStore.getState().performRetrievalSearch('WEB', 'loved the world')
    })

    expect(mockRetrievalSearch).toHaveBeenCalledWith('loved the world', {
      searchTranslationIds: ['WEB'],
      translationIds: ['WEB'],
      displayTranslationId: 'WEB',
      surface: 'manual',
      limit: 20,
      semanticK: 20
    })
    expect(mockHydrateCanonicalRefs).toHaveBeenCalled()
    const state = useScriptureStore.getState()
    expect(state.retrievalResults).toHaveLength(1)
    expect(state.retrievalResults[0]?.canonicalVerseId).toBe('JHN.3.16')
    expect(state.retrievalPartialSemantic).toBe(true)
    expect(state.retrievalProfileVersion).toBe('v1.0.0')
    expect(state.lastSearchBackend).toBe('retrieval')
  })

  it('searches multiple installed translations while hydrating the display translation only', async () => {
    act(() => {
      useBibleStore.setState({
        installedBibles: [
          {
            id: 'KJV',
            name: 'King James Version',
            language: 'en',
            createdAt: new Date(),
            updatedAt: new Date()
          },
          {
            id: 'WEB',
            name: 'World English Bible',
            language: 'en',
            createdAt: new Date(),
            updatedAt: new Date()
          }
        ]
      })
      useSettingsStore.setState({
        searchCorpusMode: 'automatic',
        searchTranslationIds: [],
        primaryTranslationId: 'KJV'
      })
    })
    mockRetrievalSearch.mockResolvedValueOnce({
      success: true,
      data: {
        query: 'loved',
        profileVersion: 'v1.0.0',
        surface: 'manual',
        candidates: [
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 0.8,
            sources: ['lexical'],
            chunkIds: [],
            agreementCount: 2
          }
        ],
        partial: { semantic: false, semanticOutcome: 'included' }
      }
    })
    mockHydrateCanonicalRefs.mockResolvedValueOnce({
      success: true,
      data: [
        {
          canonicalVerseId: 'JHN.3.16',
          spanEndVerseId: 'JHN.3.16',
          bookNumber: 43,
          bookName: 'John',
          bookAbbreviation: 'Jhn',
          chapter: 3,
          verseStart: 16,
          verseEnd: 16,
          text: 'For God so loved the world',
          score: 0.8,
          sources: ['lexical']
        }
      ]
    })

    await act(async () => {
      await useScriptureStore.getState().performRetrievalSearch('KJV', 'loved')
    })

    expect(mockRetrievalSearch).toHaveBeenCalledWith(
      'loved',
      expect.objectContaining({
        searchTranslationIds: expect.arrayContaining(['KJV', 'WEB']),
        displayTranslationId: 'KJV'
      })
    )
    const searchIds = mockRetrievalSearch.mock.calls[0]?.[1]?.searchTranslationIds as string[]
    expect(searchIds.length).toBeGreaterThanOrEqual(2)
    expect(mockHydrateCanonicalRefs).toHaveBeenCalledWith('KJV', expect.any(Array))
  })

  it('ignores stale retrieval responses when a newer search supersedes them', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined
    mockRetrievalSearch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        })
    )
    mockRetrievalSearch.mockResolvedValueOnce({
      success: true,
      data: {
        query: 'second',
        profileVersion: 'v1.0.0',
        surface: 'manual',
        candidates: [],
        partial: { semantic: false, semanticOutcome: 'included' }
      }
    })
    mockHydrateCanonicalRefs.mockResolvedValue({ success: true, data: [] })

    const first = act(async () => {
      await useScriptureStore.getState().performRetrievalSearch('WEB', 'first')
    })
    await act(async () => {
      await useScriptureStore.getState().performRetrievalSearch('WEB', 'second')
    })
    resolveFirst({
      success: true,
      data: {
        query: 'first',
        profileVersion: 'v1.0.0',
        surface: 'manual',
        candidates: [
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 1,
            sources: ['lexical'],
            chunkIds: []
          }
        ],
        partial: { semantic: false, semanticOutcome: 'included' }
      }
    })
    await first
    expect(useScriptureStore.getState().searchQuery).toBe('second')
    expect(useScriptureStore.getState().retrievalResults).toEqual([])
  })

  it('keeps substring fallback results when a slower retrieval completes later', async () => {
    let resolveRetrieval: (value: unknown) => void = () => undefined
    mockRetrievalSearch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRetrieval = resolve
        })
    )
    mockSearch.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'WEB-1',
          translationId: 'WEB',
          bookNumber: 43,
          bookName: 'John',
          bookAbbreviation: 'Jhn',
          chapter: 3,
          verse: 16,
          text: 'For God so loved the world'
        }
      ]
    })

    const retrieval = act(async () => {
      await useScriptureStore.getState().performRetrievalSearch('WEB', 'loved')
    })
    await act(async () => {
      await useScriptureStore.getState().performSearch('WEB', 'loved')
    })
    resolveRetrieval({
      success: true,
      data: {
        query: 'loved',
        profileVersion: 'v1.0.0',
        surface: 'manual',
        candidates: [
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 1,
            sources: ['semantic'],
            chunkIds: []
          }
        ],
        partial: { semantic: true, semanticOutcome: 'unavailable' }
      }
    })
    await retrieval
    const state = useScriptureStore.getState()
    expect(state.lastSearchBackend).toBe('like')
    expect(state.searchResults).toHaveLength(1)
    expect(state.retrievalResults).toEqual([])
    expect(state.retrievalPartialSemantic).toBe(false)
  })

  it('records a search error when hydrate fails with candidates present', async () => {
    mockRetrievalSearch.mockResolvedValueOnce({
      success: true,
      data: {
        query: 'loved',
        profileVersion: 'v1.0.0',
        surface: 'manual',
        candidates: [
          {
            canonicalVerseId: 'JHN.3.16',
            spanEndVerseId: 'JHN.3.16',
            score: 1,
            sources: ['semantic'],
            chunkIds: []
          }
        ],
        partial: { semantic: false, semanticOutcome: 'included' }
      }
    })
    mockHydrateCanonicalRefs.mockResolvedValueOnce({ success: true, data: [] })
    await act(async () => {
      await useScriptureStore.getState().performRetrievalSearch('WEB', 'loved')
    })
    expect(useScriptureStore.getState().retrievalSearchError).toMatch(/could not be shown/i)
    expect(useScriptureStore.getState().retrievalResults).toEqual([])
  })

  it('marks semantic unavailable when no active index-ready model exists', async () => {
    mockGetModelStatus.mockResolvedValueOnce({
      success: true,
      data: {
        desiredTier: 'balanced',
        activeModelId: null,
        models: [
          {
            phase: 'idle',
            modelInstalled: false,
            artifactsInstalled: [],
            indexReady: false,
            isActive: false,
            isDesired: true,
            manifest: {
              id: 'm1',
              tier: 'balanced',
              displayName: 'Balanced',
              hfModelId: 'x',
              embeddingDimension: 384
            }
          }
        ]
      }
    })
    await act(async () => {
      await useScriptureStore.getState().refreshRetrievalAvailability()
    })
    expect(useScriptureStore.getState().retrievalSemanticAvailable).toBe(false)
  })

  it('prepareSemanticSearch activates the default model and refreshes availability', async () => {
    mockActivateModel.mockResolvedValueOnce({ success: true, data: {} })
    mockGetModelStatus.mockResolvedValueOnce({
      success: true,
      data: {
        desiredTier: 'fast',
        activeModelId: 'balanced-bge-small-en',
        activeSemanticCorpusId: 'WEB',
        models: [
          {
            phase: 'active',
            modelInstalled: true,
            artifactsInstalled: ['key'],
            indexReady: true,
            isActive: true,
            isDesired: true,
            manifest: {
              id: 'balanced-bge-small-en',
              tier: 'balanced',
              displayName: 'Balanced',
              hfModelId: 'x',
              embeddingDimension: 384
            }
          }
        ]
      }
    })
    await act(async () => {
      await useScriptureStore.getState().prepareSemanticSearch()
    })
    expect(mockActivateModel).toHaveBeenCalledWith('balanced-bge-small-en')
    expect(useScriptureStore.getState().retrievalSemanticAvailable).toBe(true)
    expect(useScriptureStore.getState().retrievalSemanticCorpusId).toBe('WEB')
    expect(useScriptureStore.getState().retrievalPreparing).toBe(false)
  })
})
