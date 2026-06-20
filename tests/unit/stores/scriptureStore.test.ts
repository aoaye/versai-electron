import { act } from 'react'
import { useScriptureStore } from '../../../src/renderer/src/stores/scriptureStore'
import {
  ScriptureBookInfo,
  ScriptureVerseInfo,
  FavoriteScriptureInfo
} from '../../../src/shared/types'

const mockGetBooks = jest.fn()
const mockGetChaptersCount = jest.fn()
const mockGetVersesCount = jest.fn()
const mockGetVersesByRange = jest.fn()
const mockSearch = jest.fn()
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
        search: mockSearch,
        getFavorites: mockGetFavorites,
        addFavorite: mockAddFavorite,
        deleteFavorite: mockDeleteFavorite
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
        selectedVerseStart: null,
        selectedVerseEnd: null,
        loadedVerses: [],
        searchResults: [],
        favorites: [],
        recents: [],
        loading: false,
        searchQuery: ''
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
  })

  it('loads preview verses for selected range', async () => {
    act(() => {
      useScriptureStore.setState({
        activeBook: { bookNumber: 1, bookName: 'Genesis', bookAbbreviation: 'Gen' },
        activeChapter: 1,
        selectedVerseStart: 1,
        selectedVerseEnd: 3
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
      }
    ]
    mockGetVersesByRange.mockResolvedValueOnce({ success: true, data: mockVerses })

    await act(async () => {
      await useScriptureStore.getState().loadPreviewVerses('KJV')
    })

    expect(mockGetVersesByRange).toHaveBeenCalledWith('KJV', 1, 1, 1, 3)
    expect(useScriptureStore.getState().loadedVerses).toEqual(mockVerses)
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

  it('toggles favorite scripture (adds if not exists, deletes if exists)', async () => {
    const mockFavs: FavoriteScriptureInfo[] = [
      {
        id: 'f-1',
        bookNumber: 1,
        bookName: 'Genesis',
        chapter: 1,
        verseStart: 1,
        verseEnd: 1,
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
      createdAt: new Date()
    }
    mockAddFavorite.mockResolvedValueOnce({ success: true, data: addedFav })
    await act(async () => {
      await useScriptureStore.getState().toggleFavorite(19, 'Psalms', 23, 1, 6)
    })
    expect(mockAddFavorite).toHaveBeenCalledWith(19, 'Psalms', 23, 1, 6)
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
})
