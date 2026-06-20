import { act } from 'react'
import { useSongStore } from '../../../src/renderer/src/stores/songStore'
import { SongWithTags } from '../../../src/shared/types'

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
  act(() => {
    useSongStore.setState({
      songs: mockSongs,
      recentSongs: [],
      mostUsedSongs: [],
      loading: false,
      searchQuery: '',
      selectedTagId: null,
      favoritesOnly: false,
      sortBy: 'title'
    })
  })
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
      act(() => useSongStore.getState().setSearchQuery('Grace'))
      expect(useSongStore.getState().searchQuery).toBe('Grace')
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

    it('filters by search query matching title', () => {
      act(() => useSongStore.getState().setSearchQuery('Great'))
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('How Great Thou Art')
    })

    it('filters by search query matching lyrics case-insensitively', () => {
      act(() => useSongStore.getState().setSearchQuery('sweet'))
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('Amazing Grace')
    })

    it('filters by search query matching artist', () => {
      act(() => useSongStore.getState().setSearchQuery('Newton'))
      const filtered = useSongStore.getState().getFilteredSongs()
      expect(filtered).toHaveLength(1)
      expect(filtered[0].title).toBe('Amazing Grace')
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
})
