import { act } from 'react'
import { useSongStore } from '../../../src/renderer/src/stores/songStore'
import { SongWithTags } from '../../../src/shared/types'

const mockCreate = jest.fn()
const mockUpdate = jest.fn()
const mockDelete = jest.fn()
const mockGetAll = jest.fn()
const mockGetRecent = jest.fn()
const mockGetMostUsed = jest.fn()
const mockSearch = jest.fn()

beforeAll(() => {
  global.window = {
    api: {
      songs: {
        create: mockCreate,
        update: mockUpdate,
        delete: mockDelete,
        getAll: mockGetAll,
        getRecent: mockGetRecent,
        getMostUsed: mockGetMostUsed,
        search: mockSearch
      }
    }
  } as unknown as Window & typeof globalThis
})

const mockSongs: SongWithTags[] = [
  {
    id: '1',
    title: 'Amazing Grace',
    artist: 'John Newton',
    composer: null,
    lyrics: 'Amazing grace how sweet the sound...',
    verseArrangement: null,
    isFavorite: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    tags: [
      { id: 't-hymn', name: 'Hymn', createdAt: new Date() },
      { id: 't-classic', name: 'Classic', createdAt: new Date() }
    ]
  },
  {
    id: '2',
    title: 'How Great Thou Art',
    artist: 'Stuart K. Hine',
    composer: null,
    lyrics: 'O Lord my God when I in awesome wonder...',
    verseArrangement: null,
    isFavorite: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    tags: [
      { id: 't-worship', name: 'Worship', createdAt: new Date() },
      { id: 't-classic', name: 'Classic', createdAt: new Date() }
    ]
  },
  {
    id: '3',
    title: 'Be Thou My Vision',
    artist: 'Dallan Forgaill',
    composer: null,
    lyrics: 'Be Thou my Vision, O Lord of my heart...',
    verseArrangement: null,
    isFavorite: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    tags: [{ id: 't-hymn', name: 'Hymn', createdAt: new Date() }]
  }
]

beforeEach(() => {
  jest.clearAllMocks()
  mockSearch.mockResolvedValue({ success: true, data: [] })
  act(() => {
    useSongStore.setState({
      songs: mockSongs,
      recentSongs: [],
      mostUsedSongs: [],
      searchResults: [],
      searchLoading: false,
      loading: false,
      searchQuery: '',
      selectedTagId: null,
      favoritesOnly: false,
      sortBy: 'title'
    })
  })
})

afterEach(() => {
  jest.useRealTimers()
})

describe('songStore', () => {
  it('defaults to correct initial state', () => {
    const { searchQuery, selectedTagId, favoritesOnly, sortBy } = useSongStore.getState()
    expect(searchQuery).toBe('')
    expect(selectedTagId).toBeNull()
    expect(favoritesOnly).toBe(false)
    expect(sortBy).toBe('title')
  })

  describe('setters', () => {
    it('updates search query', () => {
      jest.useFakeTimers()
      act(() => useSongStore.getState().setSearchQuery('Grace'))
      expect(useSongStore.getState().searchQuery).toBe('Grace')
      act(() => {
        jest.runOnlyPendingTimers()
      })
    })

    it('updates selected tag id', () => {
      act(() => useSongStore.getState().setSelectedTagId('t-hymn'))
      expect(useSongStore.getState().selectedTagId).toBe('t-hymn')
    })

    it('updates favorites only filter', () => {
      act(() => useSongStore.getState().setFavoritesOnly(true))
      expect(useSongStore.getState().favoritesOnly).toBe(true)
    })

    it('updates sort option', () => {
      act(() => useSongStore.getState().setSortBy('popular'))
      expect(useSongStore.getState().sortBy).toBe('popular')
    })
  })

  describe('getAllTags', () => {
    it('extracts and sorts unique tags from loaded songs', () => {
      const tags = useSongStore.getState().getAllTags()
      expect(tags).toHaveLength(3)
      expect(tags[0].name).toBe('Classic')
      expect(tags[1].name).toBe('Hymn')
      expect(tags[2].name).toBe('Worship')
    })
  })

  describe('getFilteredSongs', () => {
    it('returns all songs sorted alphabetically by title by default', () => {
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(3)
      expect(filtered[0].title).toBe('Amazing Grace')
      expect(filtered[1].title).toBe('Be Thou My Vision')
      expect(filtered[2].title).toBe('How Great Thou Art')
    })

    it('filters by favorites only', () => {
      act(() => useSongStore.getState().setFavoritesOnly(true))
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('How Great Thou Art')
    })

    it('filters by tag id', () => {
      act(() => useSongStore.getState().setSelectedTagId('t-hymn'))
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(2)
      expect(filtered[0].title).toBe('Amazing Grace')
      expect(filtered[1].title).toBe('Be Thou My Vision')
    })

    it('filters by search query matching title via searchResults (FTS)', () => {
      act(() => {
        useSongStore.setState({
          searchQuery: 'Great',
          searchResults: [mockSongs[1]]
        })
      })
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('How Great Thou Art')
    })

    it('uses FTS searchResults instead of scanning in-memory lyrics', () => {
      act(() => {
        useSongStore.setState({
          searchQuery: 'sweet',
          searchResults: [mockSongs[0]]
        })
      })
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('Amazing Grace')
    })

    it('filters by search query matching artist via searchResults', () => {
      act(() => {
        useSongStore.setState({
          searchQuery: 'Newton',
          searchResults: [mockSongs[0]]
        })
      })
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('Amazing Grace')
    })

    it('returns FTS tag-name matches from searchResults when searching', () => {
      act(() => {
        useSongStore.setState({
          searchQuery: 'worship',
          searchResults: [mockSongs[1]]
        })
      })
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('How Great Thou Art')
    })

    it('sorts by artist', () => {
      act(() => useSongStore.getState().setSortBy('artist'))
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(3)
      expect(filtered[0].artist).toBe('Dallan Forgaill') // Be Thou My Vision
      expect(filtered[1].artist).toBe('John Newton') // Amazing Grace
      expect(filtered[2].artist).toBe('Stuart K. Hine') // How Great Thou Art
    })

    it('sorts by recent usage order', () => {
      act(() => {
        useSongStore.setState({
          recentSongs: [mockSongs[1], mockSongs[0]] // How Great, Amazing
        })
        useSongStore.getState().setSortBy('recent')
      })
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(3)
      expect(filtered[0].title).toBe('How Great Thou Art')
      expect(filtered[1].title).toBe('Amazing Grace')
      expect(filtered[2].title).toBe('Be Thou My Vision') // Fallback alphabetical
    })

    it('sorts by popularity usage count order', () => {
      act(() => {
        useSongStore.setState({
          mostUsedSongs: [mockSongs[2], mockSongs[1]] // Be Thou, How Great
        })
        useSongStore.getState().setSortBy('popular')
      })
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(3)
      expect(filtered[0].title).toBe('Be Thou My Vision')
      expect(filtered[1].title).toBe('How Great Thou Art')
      expect(filtered[2].title).toBe('Amazing Grace') // Fallback alphabetical
    })
  })

  describe('actions calling window.api.songs', () => {
    beforeEach(() => {
      jest.clearAllMocks()
      // Mock fetchSongs call inside the action
      mockGetAll.mockResolvedValue({ success: true, data: mockSongs })
      mockGetRecent.mockResolvedValue({ success: true, data: [] })
      mockGetMostUsed.mockResolvedValue({ success: true, data: [] })
    })

    it('createSong calls window.api.songs.create and fetches songs on success', async () => {
      mockCreate.mockResolvedValue({ success: true })

      const songData = {
        id: 'new-id',
        title: 'New Song',
        artist: 'New Artist',
        composer: null,
        lyrics: 'Lyrics',
        verseArrangement: null,
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }
      const tags = ['NewTag']

      const result = await useSongStore.getState().createSong(songData, tags)

      expect(result).toBe(true)
      expect(mockCreate).toHaveBeenCalledWith(songData, tags)
      expect(mockGetAll).toHaveBeenCalled()
    })

    it('createSong with skipRefresh does not fetch songs', async () => {
      mockCreate.mockResolvedValue({ success: true })

      const songData = {
        id: 'new-id',
        title: 'New Song',
        artist: 'New Artist',
        composer: null,
        lyrics: 'Lyrics',
        verseArrangement: null,
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }

      const result = await useSongStore.getState().createSong(songData, [], { skipRefresh: true })

      expect(result).toBe(true)
      expect(mockCreate).toHaveBeenCalled()
      expect(mockGetAll).not.toHaveBeenCalled()
    })

    it('createSong returns false and does not fetch songs on failure', async () => {
      mockCreate.mockResolvedValue({ success: false, error: { message: 'Failed' } })

      const songData = {
        id: 'new-id',
        title: 'New Song',
        artist: 'New Artist',
        composer: null,
        lyrics: 'Lyrics',
        verseArrangement: null,
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }

      const result = await useSongStore.getState().createSong(songData, [])

      expect(result).toBe(false)
      expect(mockCreate).toHaveBeenCalled()
      expect(mockGetAll).not.toHaveBeenCalled()
    })

    it('updateSong calls window.api.songs.update and fetches songs on success', async () => {
      mockUpdate.mockResolvedValue({ success: true })

      const id = '1'
      const updateData = { title: 'Updated Title' }
      const tags = ['UpdatedTag']

      const result = await useSongStore.getState().updateSong(id, updateData, tags)

      expect(result).toBe(true)
      expect(mockUpdate).toHaveBeenCalledWith(id, updateData, tags)
      expect(mockGetAll).toHaveBeenCalled()
    })

    it('deleteSong calls window.api.songs.delete and fetches songs on success', async () => {
      mockDelete.mockResolvedValue({ success: true })

      const id = '1'
      const result = await useSongStore.getState().deleteSong(id)

      expect(result).toBe(true)
      expect(mockDelete).toHaveBeenCalledWith(id)
      expect(mockGetAll).toHaveBeenCalled()
    })
  })
})
