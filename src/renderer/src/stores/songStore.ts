import { create } from 'zustand'
import { SongWithTags, SongTagInfo } from '../../../shared/types'

export interface SongState {
  songs: SongWithTags[]
  recentSongs: SongWithTags[]
  mostUsedSongs: SongWithTags[]
  loading: boolean
  searchQuery: string
  selectedTagId: string | null
  favoritesOnly: boolean
  sortBy: 'title' | 'artist' | 'recent' | 'popular'

  fetchSongs: () => Promise<void>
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
    tagNames: string[]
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

export const useSongStore = create<SongState>((set, get) => ({
  songs: [],
  recentSongs: [],
  mostUsedSongs: [],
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

  toggleFavorite: async (id: string) => {
    try {
      const res = await window.api.songs.toggleFavorite(id)
      if (res.success) {
        // Update local state instantly for snappy UI response
        set((state) => ({
          songs: state.songs.map((s) => (s.id === id ? { ...s, isFavorite: !s.isFavorite } : s)),
          recentSongs: state.recentSongs.map((s) =>
            s.id === id ? { ...s, isFavorite: !s.isFavorite } : s
          ),
          mostUsedSongs: state.mostUsedSongs.map((s) =>
            s.id === id ? { ...s, isFavorite: !s.isFavorite } : s
          )
        }))
      }
    } catch (err) {
      console.error('Failed to toggle favorite status:', err)
    }
  },

  createSong: async (songData, tagNames) => {
    try {
      const res = await window.api.songs.create(songData, tagNames)
      if (res.success) {
        await get().fetchSongs()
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
        return true
      }
      return false
    } catch (err) {
      console.error('Failed to delete song:', err)
      return false
    }
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),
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
    const { songs, recentSongs, mostUsedSongs, searchQuery, selectedTagId, favoritesOnly, sortBy } =
      get()

    // 1. Filter
    let filtered = [...songs]

    if (favoritesOnly) {
      filtered = filtered.filter((s) => s.isFavorite)
    }

    if (selectedTagId) {
      filtered = filtered.filter((s) => s.tags.some((t) => t.id === selectedTagId))
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      filtered = filtered.filter(
        (s) =>
          s.title.toLowerCase().includes(query) ||
          (s.artist && s.artist.toLowerCase().includes(query)) ||
          (s.lyrics && s.lyrics.toLowerCase().includes(query)) ||
          s.tags.some((t) => t.name.toLowerCase().includes(query))
      )
    }

    // 2. Sort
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
      // Sort by order in recentSongs, fallback to alphabetical
      filtered.sort((a, b) => {
        const indexA = recentSongs.findIndex((s) => s.id === a.id)
        const indexB = recentSongs.findIndex((s) => s.id === b.id)

        if (indexA !== -1 && indexB !== -1) return indexA - indexB
        if (indexA !== -1) return -1
        if (indexB !== -1) return 1
        return a.title.localeCompare(b.title)
      })
    } else if (sortBy === 'popular') {
      // Sort by order in mostUsedSongs, fallback to alphabetical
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
