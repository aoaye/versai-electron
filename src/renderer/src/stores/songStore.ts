import { create } from 'zustand'
import { SongWithTags, SongTagInfo } from '../../../shared/types'

const SEARCH_DEBOUNCE_MS = 175

export interface SongCreateOptions {
  /** When true, skip fetchSongs after create (bulk import). Default false. */
  skipRefresh?: boolean
}

export interface SongState {
  songs: SongWithTags[]
  recentSongs: SongWithTags[]
  mostUsedSongs: SongWithTags[]
  /** FTS search hits; used when searchQuery is non-empty. */
  searchResults: SongWithTags[]
  searchLoading: boolean
  loading: boolean
  searchQuery: string
  selectedTagId: string | null
  favoritesOnly: boolean
  sortBy: 'title' | 'artist' | 'recent' | 'popular'

  fetchSongs: () => Promise<void>
  /** Debounced FTS search via IPC (limit 100–200). */
  runLibrarySearch: (query: string) => void
  toggleFavorite: (id: string) => Promise<void>
  createSong: (
    songData: {
      id: string
      title: string
      artist?: string | null
      composer?: string | null
      lyrics?: string | null
      verseArrangement?: string | null
      isFavorite?: boolean
      createdAt: Date
      updatedAt: Date
    },
    tagNames: string[],
    options?: SongCreateOptions
  ) => Promise<boolean>
  updateSong: (
    id: string,
    songData: Partial<{
      title: string
      artist: string | null
      composer: string | null
      lyrics: string | null
      verseArrangement: string | null
      isFavorite: boolean
      updatedAt: Date
    }>,
    tagNames?: string[]
  ) => Promise<boolean>
  deleteSong: (id: string) => Promise<boolean>
  setSearchQuery: (query: string) => void
  setSelectedTagId: (tagId: string | null) => void
  setFavoritesOnly: (favOnly: boolean) => void
  setSortBy: (sort: 'title' | 'artist' | 'recent' | 'popular') => void
  getAllTags: () => SongTagInfo[]
  getFilteredSongs: () => SongWithTags[]
}

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null
let searchRequestId = 0

export const useSongStore = create<SongState>((set, get) => ({
  songs: [],
  recentSongs: [],
  mostUsedSongs: [],
  searchResults: [],
  searchLoading: false,
  loading: false,
  searchQuery: '',
  selectedTagId: null,
  favoritesOnly: false,
  sortBy: 'title',

  fetchSongs: async () => {
    set({ loading: true })
    try {
      const allRes = await window.api.songs.getAll()
      const recentRes = await window.api.songs.getRecent(50)
      const mostUsedRes = await window.api.songs.getMostUsed(50)

      set({
        songs: allRes.success ? allRes.data : [],
        recentSongs: recentRes.success ? recentRes.data : [],
        mostUsedSongs: mostUsedRes.success ? mostUsedRes.data : [],
        loading: false
      })
    } catch (err) {
      console.error('Failed to fetch songs:', err)
      set({ loading: false })
    }
  },

  runLibrarySearch: (query: string) => {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer)
      searchDebounceTimer = null
    }

    const trimmed = query.trim()
    if (!trimmed) {
      searchRequestId++
      set({ searchResults: [], searchLoading: false })
      return
    }

    set({ searchLoading: true })
    const requestId = ++searchRequestId

    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null
      void (async () => {
        try {
          const res = await window.api.songs.search(trimmed)
          if (requestId !== searchRequestId) return
          set({
            searchResults: res.success && res.data ? res.data : [],
            searchLoading: false
          })
        } catch (err) {
          console.error('Song FTS search failed:', err)
          if (requestId !== searchRequestId) return
          set({ searchResults: [], searchLoading: false })
        }
      })()
    }, SEARCH_DEBOUNCE_MS)
    // Avoid keeping Jest workers alive on pending debounce
    if (typeof searchDebounceTimer === 'object' && 'unref' in searchDebounceTimer) {
      searchDebounceTimer.unref()
    }
  },

  toggleFavorite: async (id: string) => {
    try {
      const res = await window.api.songs.toggleFavorite(id)
      if (res.success) {
        set((state) => ({
          songs: state.songs.map((s) => (s.id === id ? { ...s, isFavorite: !s.isFavorite } : s)),
          recentSongs: state.recentSongs.map((s) =>
            s.id === id ? { ...s, isFavorite: !s.isFavorite } : s
          ),
          mostUsedSongs: state.mostUsedSongs.map((s) =>
            s.id === id ? { ...s, isFavorite: !s.isFavorite } : s
          ),
          searchResults: state.searchResults.map((s) =>
            s.id === id ? { ...s, isFavorite: !s.isFavorite } : s
          )
        }))
      }
    } catch (err) {
      console.error('Failed to toggle favorite status:', err)
    }
  },

  createSong: async (songData, tagNames, options) => {
    try {
      const res = await window.api.songs.create(songData, tagNames)
      if (res.success) {
        if (!options?.skipRefresh) {
          await get().fetchSongs()
        }
        return true
      }
      return false
    } catch (err) {
      console.error('Failed to create song:', err)
      return false
    }
  },

  updateSong: async (id, songData, tagNames) => {
    try {
      const res = await window.api.songs.update(id, songData, tagNames)
      if (res.success) {
        await get().fetchSongs()
        const q = get().searchQuery.trim()
        if (q) get().runLibrarySearch(q)
        return true
      }
      return false
    } catch (err) {
      console.error('Failed to update song:', err)
      return false
    }
  },

  deleteSong: async (id) => {
    try {
      const res = await window.api.songs.delete(id)
      if (res.success) {
        await get().fetchSongs()
        const q = get().searchQuery.trim()
        if (q) get().runLibrarySearch(q)
        return true
      }
      return false
    } catch (err) {
      console.error('Failed to delete song:', err)
      return false
    }
  },

  setSearchQuery: (searchQuery) => {
    set({ searchQuery })
    get().runLibrarySearch(searchQuery)
  },

  setSelectedTagId: (selectedTagId) => set({ selectedTagId }),
  setFavoritesOnly: (favoritesOnly) => set({ favoritesOnly }),
  setSortBy: (sortBy) => set({ sortBy }),

  getAllTags: () => {
    const tagsMap = new Map<string, SongTagInfo>()
    get().songs.forEach((song) => {
      song.tags.forEach((tag) => {
        tagsMap.set(tag.id, tag)
      })
    })
    return Array.from(tagsMap.values()).sort((a, b) => a.name.localeCompare(b.name))
  },

  getFilteredSongs: () => {
    const {
      songs,
      recentSongs,
      mostUsedSongs,
      searchQuery,
      searchResults,
      selectedTagId,
      favoritesOnly,
      sortBy
    } = get()

    // When searching, start from FTS hits (title/artist/lyrics) — never scan in-memory lyrics.
    let filtered = searchQuery.trim() ? [...searchResults] : [...songs]

    if (favoritesOnly) {
      filtered = filtered.filter((s) => s.isFavorite)
    }

    if (selectedTagId) {
      filtered = filtered.filter((s) => s.tags.some((t) => t.id === selectedTagId))
    }

    // Client-side title/artist/tag refine for tag-name matches when not using FTS-only path...
    // Tag names are not in FTS; if query looks like a tag, also include tag matches from full list.
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      const tagMatches = songs.filter(
        (s) =>
          s.tags.some((t) => t.name.toLowerCase().includes(query)) &&
          !filtered.some((f) => f.id === s.id)
      )
      if (tagMatches.length > 0) {
        filtered = [...filtered, ...tagMatches]
      }
    }

    if (sortBy === 'title') {
      filtered.sort((a, b) => a.title.localeCompare(b.title))
    } else if (sortBy === 'artist') {
      filtered.sort((a, b) => {
        const artistA = a.artist || ''
        const artistB = b.artist || ''
        if (!artistA && artistB) return 1
        if (artistA && !artistB) return -1
        if (!artistA && !artistB) return a.title.localeCompare(b.title)
        return artistA.localeCompare(artistB)
      })
    } else if (sortBy === 'recent') {
      filtered.sort((a, b) => {
        const indexA = recentSongs.findIndex((s) => s.id === a.id)
        const indexB = recentSongs.findIndex((s) => s.id === b.id)

        if (indexA !== -1 && indexB !== -1) return indexA - indexB
        if (indexA !== -1) return -1
        if (indexB !== -1) return 1
        return a.title.localeCompare(b.title)
      })
    } else if (sortBy === 'popular') {
      filtered.sort((a, b) => {
        const indexA = mostUsedSongs.findIndex((s) => s.id === a.id)
        const indexB = mostUsedSongs.findIndex((s) => s.id === b.id)

        if (indexA !== -1 && indexB !== -1) return indexA - indexB
        if (indexA !== -1) return -1
        if (indexB !== -1) return 1
        return a.title.localeCompare(b.title)
      })
    }

    return filtered
  }
}))
