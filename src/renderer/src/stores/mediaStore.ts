import { create } from 'zustand'
import { MediaFolder, MediaInfo } from '../../../shared/types'
import { ToastType, ToastItem } from '../components/ui/Toast'

/** Shared clock for Media Preview + Output Preview/Live mirrors */
export interface MediaPlaybackState {
  isPlaying: boolean
  currentTime: number
  duration: number
  isMuted: boolean
  isLooping: boolean
  /** Bumped on explicit seeks so followers force-sync even for small deltas */
  seekEpoch: number
}

export const createDefaultPlayback = (): MediaPlaybackState => ({
  isPlaying: true,
  currentTime: 0,
  duration: 0,
  isMuted: true,
  isLooping: true,
  seekEpoch: 0
})

export interface MediaState {
  activeCategory: 'loops' | 'themes' | 'slides' | 'videos' | 'images' | 'audio' | 'recent'
  currentFolderId: string | null
  folders: MediaFolder[]
  mediaList: MediaInfo[]
  recentUploads: MediaInfo[]
  recentUsed: MediaInfo[]
  mostUsed: MediaInfo[]
  favoriteMedia: MediaInfo[]
  breadcrumbs: { id: string | null; name: string }[]
  loading: boolean
  selectedIds: string[]

  setActiveCategory: (
    category: 'loops' | 'themes' | 'slides' | 'videos' | 'images' | 'audio' | 'recent'
  ) => void
  setCurrentFolderId: (folderId: string | null) => void
  setBreadcrumbs: (breadcrumbs: { id: string | null; name: string }[]) => void
  setSelectedIds: (selectedIds: string[]) => void
  clearSelection: () => void
  navigateToFolder: (id: string | null, name: string) => void
  navigateUp: () => void
  fetchCategoryContents: () => Promise<void>
  fetchRecentUploads: (limit?: number) => Promise<void>
  fetchUsageLists: (limit?: number) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  logUsage: (id: string) => Promise<void>
  createFolder: (name: string) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  renameFolder: (id: string, name: string) => Promise<void>
  importFiles: (toastApi: {
    toast: (message: string, type?: ToastType, duration?: number) => string
    updateToast: (id: string, updates: Partial<Omit<ToastItem, 'id'>>) => void
  }) => Promise<void>
  importFromPaths: (
    filePaths: string[],
    toastApi: {
      toast: (message: string, type?: ToastType, duration?: number) => string
      updateToast: (id: string, updates: Partial<Omit<ToastItem, 'id'>>) => void
    }
  ) => Promise<void>
  deleteItem: (id: string) => Promise<void>
  renameItem: (id: string, title: string) => Promise<void>
  reprocessMetadata: (id: string) => Promise<void>
  updateOptions: (id: string, loop: boolean, preload: 'auto' | 'metadata' | 'none') => Promise<void>

  previewBackgroundMedia: string
  liveBackgroundMedia: string
  /** Preview playback state (MediaPreview master + OutputPreview preview mirror). */
  playback: MediaPlaybackState
  /** Independent Live/Audience playback state (copied on goLive, unaffected by different previews). */
  livePlayback: MediaPlaybackState
  setPreviewBackgroundMedia: (media: string) => void
  setLiveBackgroundMedia: (media: string) => void
  goLiveBackgroundMedia: () => void
  setPlayback: (partial: Partial<MediaPlaybackState>) => void
  seekPlayback: (time: number) => void
  togglePlaybackPlaying: () => void
  togglePlaybackMuted: () => void
  togglePlaybackLooping: () => void
  setLivePlayback: (partial: Partial<MediaPlaybackState>) => void
  seekLivePlayback: (time: number) => void
  toggleLivePlaybackPlaying: () => void
  toggleLivePlaybackMuted: () => void
  toggleLivePlaybackLooping: () => void
}

function isPreviewSyncedWithLive(
  state: Pick<MediaState, 'previewBackgroundMedia' | 'liveBackgroundMedia'>
): boolean {
  const previewNorm = state.previewBackgroundMedia.replace(/\\/g, '/').toLowerCase()
  const liveNorm = state.liveBackgroundMedia.replace(/\\/g, '/').toLowerCase()
  return !!previewNorm && !!liveNorm && previewNorm === liveNorm
}

export const useMediaStore = create<MediaState>((set, get) => ({
  activeCategory: 'loops',
  currentFolderId: null,
  folders: [],
  mediaList: [],
  recentUploads: [],
  recentUsed: [],
  mostUsed: [],
  favoriteMedia: [],
  breadcrumbs: [{ id: null, name: 'Root' }],
  loading: false,
  selectedIds: [],

  previewBackgroundMedia: '',
  liveBackgroundMedia: '',
  playback: createDefaultPlayback(),
  livePlayback: createDefaultPlayback(),

  setSelectedIds: (selectedIds) => set({ selectedIds }),
  clearSelection: () => set({ selectedIds: [] }),

  setActiveCategory: (activeCategory) => {
    set({
      activeCategory,
      currentFolderId: null,
      breadcrumbs: [{ id: null, name: 'Root' }],
      folders: [],
      mediaList: [],
      selectedIds: []
    })
    if (
      activeCategory === 'loops' ||
      activeCategory === 'videos' ||
      activeCategory === 'images' ||
      activeCategory === 'audio'
    ) {
      get().fetchCategoryContents()
    } else if (activeCategory === 'recent') {
      get().fetchRecentUploads()
    }
  },

  setCurrentFolderId: (currentFolderId) => set({ currentFolderId }),
  setBreadcrumbs: (breadcrumbs) => set({ breadcrumbs }),

  navigateToFolder: (id, name) => {
    const { breadcrumbs } = get()
    if (id === null) {
      set({ currentFolderId: null, breadcrumbs: [{ id: null, name: 'Root' }] })
    } else {
      // Find if we are navigating to an already existing breadcrumb (to truncate back)
      const existingIdx = breadcrumbs.findIndex((b) => b.id === id)
      if (existingIdx !== -1) {
        set({
          currentFolderId: id,
          breadcrumbs: breadcrumbs.slice(0, existingIdx + 1)
        })
      } else {
        set({
          currentFolderId: id,
          breadcrumbs: [...breadcrumbs, { id, name }]
        })
      }
    }
    get().fetchCategoryContents()
  },

  navigateUp: () => {
    const { breadcrumbs } = get()
    if (breadcrumbs.length <= 1) return

    const newBreadcrumbs = breadcrumbs.slice(0, -1)
    const parentFolder = newBreadcrumbs[newBreadcrumbs.length - 1]
    set({
      currentFolderId: parentFolder.id,
      breadcrumbs: newBreadcrumbs
    })
    get().fetchCategoryContents()
  },

  fetchCategoryContents: async () => {
    const { activeCategory, currentFolderId } = get()

    let mediaType: 'image' | 'video' | 'audio' | 'background' | null = null
    if (activeCategory === 'loops') mediaType = 'background'
    else if (activeCategory === 'videos') mediaType = 'video'
    else if (activeCategory === 'images') mediaType = 'image'
    else if (activeCategory === 'audio') mediaType = 'audio'

    if (!mediaType) {
      set({ folders: [], mediaList: [] })
      return
    }

    set({ loading: true })
    try {
      const res = await window.api.media.getCategoryContents(mediaType, currentFolderId)
      if (res.success && res.data) {
        set({
          folders: res.data.folders as MediaFolder[],
          mediaList: res.data.items as MediaInfo[]
        })
      }
    } catch (e) {
      console.error('Failed to fetch category contents:', e)
    } finally {
      set({ loading: false })
    }
  },

  fetchRecentUploads: async (limit = 20) => {
    set({ loading: true })
    try {
      const res = await window.api.media.getRecent(limit)
      if (res.success && res.data) {
        set({ recentUploads: res.data as MediaInfo[] })
      }
    } catch (e) {
      console.error('Failed to fetch recent uploads:', e)
    } finally {
      set({ loading: false })
    }
  },

  fetchUsageLists: async (limit = 12) => {
    try {
      const [recentRes, mostRes, favRes] = await Promise.all([
        window.api.media.getRecentUsed(limit),
        window.api.media.getMostUsed(limit),
        window.api.media.getFavorites(50)
      ])
      set({
        recentUsed: recentRes.success && recentRes.data ? recentRes.data : [],
        mostUsed: mostRes.success && mostRes.data ? mostRes.data : [],
        favoriteMedia: favRes.success && favRes.data ? favRes.data : []
      })
    } catch (e) {
      console.error('Failed to fetch media usage lists:', e)
    }
  },

  toggleFavorite: async (id) => {
    try {
      const res = await window.api.media.toggleFavorite(id)
      if (!res.success) return
      const flip = (list: MediaInfo[]): MediaInfo[] =>
        list.map((m) => (m.id === id ? { ...m, isFavorite: !m.isFavorite } : m))
      set((state) => ({
        mediaList: flip(state.mediaList),
        recentUploads: flip(state.recentUploads),
        recentUsed: flip(state.recentUsed),
        mostUsed: flip(state.mostUsed)
      }))
      await get().fetchUsageLists()
    } catch (e) {
      console.error('Failed to toggle media favorite:', e)
    }
  },

  logUsage: async (id) => {
    try {
      await window.api.media.logUsage(id)
      void get().fetchUsageLists()
    } catch (e) {
      console.error('Failed to log media usage:', e)
    }
  },

  createFolder: async (name) => {
    const { activeCategory, currentFolderId } = get()
    let mediaType: 'image' | 'video' | 'audio' | 'background' | null = null
    if (activeCategory === 'loops') mediaType = 'background'
    else if (activeCategory === 'videos') mediaType = 'video'
    else if (activeCategory === 'images') mediaType = 'image'
    else if (activeCategory === 'audio') mediaType = 'audio'

    if (!mediaType) return

    try {
      const res = await window.api.media.createFolder(name, mediaType, currentFolderId)
      if (res.success) {
        await get().fetchCategoryContents()
      }
    } catch (e) {
      console.error('Failed to create folder:', e)
    }
  },

  deleteFolder: async (id) => {
    try {
      const res = await window.api.media.deleteFolder(id)
      if (res.success) {
        await get().fetchCategoryContents()
      }
    } catch (e) {
      console.error('Failed to delete folder:', e)
    }
  },

  renameFolder: async (id, name) => {
    try {
      const res = await window.api.media.renameFolder(id, name)
      if (res.success) {
        await get().fetchCategoryContents()
      }
    } catch (e) {
      console.error('Failed to rename folder:', e)
    }
  },

  importFiles: async (toasts) => importMedia(get(), toasts),
  importFromPaths: async (paths, toasts) => importMedia(get(), toasts, paths),

  deleteItem: async (id) => {
    try {
      const res = await window.api.media.deleteItem(id)
      if (res.success) {
        await get().fetchCategoryContents()
      }
    } catch (e) {
      console.error('Failed to delete item:', e)
    }
  },

  renameItem: async (id, title) => {
    try {
      const res = await window.api.media.renameItem(id, title)
      if (res.success) {
        await get().fetchCategoryContents()
      }
    } catch (e) {
      console.error('Failed to rename item:', e)
    }
  },

  reprocessMetadata: async (id) => {
    try {
      await window.api.media.reprocessMetadata(id)
      await get().fetchCategoryContents()
    } catch (e) {
      console.error('Failed to reprocess metadata:', e)
    }
  },

  updateOptions: async (id, loop, preload) => {
    try {
      await window.api.media.updateOptions(id, loop, preload)
      await get().fetchCategoryContents()
    } catch (e) {
      console.error('Failed to update media options:', e)
    }
  },

  setPreviewBackgroundMedia: (previewBackgroundMedia) => {
    const prev = get().previewBackgroundMedia
    if (prev === previewBackgroundMedia) {
      set({ previewBackgroundMedia })
      return
    }

    // Clearing the center media overlay — stop the shared clock so Live (if different) is untouched
    if (!previewBackgroundMedia) {
      set({
        previewBackgroundMedia: '',
        playback: {
          ...get().playback,
          isPlaying: false
        }
      })
      return
    }

    // Resolve default loop from library metadata when available
    const norm = previewBackgroundMedia.replace(/\\/g, '/').toLowerCase()
    const item = [...get().mediaList, ...get().recentUploads].find(
      (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
    )
    const defaultLoop = item?.loop != null ? !!item.loop : item?.mediaType === 'background'

    set({
      previewBackgroundMedia,
      playback: {
        ...createDefaultPlayback(),
        isLooping: defaultLoop ?? true,
        isMuted: true
      }
    })
  },
  setLiveBackgroundMedia: (liveBackgroundMedia) =>
    set((state) => {
      if (!liveBackgroundMedia) {
        return {
          liveBackgroundMedia: '',
          livePlayback: {
            ...state.livePlayback,
            isPlaying: false
          }
        }
      }
      const norm = liveBackgroundMedia.replace(/\\/g, '/').toLowerCase()
      const item = [...state.mediaList, ...state.recentUploads].find(
        (m) => m.filePath.replace(/\\/g, '/').toLowerCase() === norm
      )
      const defaultLoop = item?.loop != null ? !!item.loop : item?.mediaType === 'background'
      return {
        liveBackgroundMedia,
        livePlayback: {
          ...createDefaultPlayback(),
          isLooping: defaultLoop ?? true,
          isMuted: item?.mediaType === 'background'
        }
      }
    }),
  goLiveBackgroundMedia: () =>
    set((state) => ({
      liveBackgroundMedia: state.previewBackgroundMedia,
      // Promote preview playback -> livePlayback so Live resumes mid-stream
      livePlayback: {
        ...state.playback,
        seekEpoch: state.livePlayback.seekEpoch + 1
      },
      playback: {
        ...state.playback,
        seekEpoch: state.playback.seekEpoch + 1
      }
    })),

  setPlayback: (partial) =>
    set((state) => {
      const nextPlayback = { ...state.playback, ...partial }
      return isPreviewSyncedWithLive(state)
        ? { playback: nextPlayback, livePlayback: { ...state.livePlayback, ...partial } }
        : { playback: nextPlayback }
    }),

  seekPlayback: (time) =>
    set((state) => {
      const nextTime = Math.max(0, time)
      const nextPlayback = {
        ...state.playback,
        currentTime: nextTime,
        seekEpoch: state.playback.seekEpoch + 1
      }
      return isPreviewSyncedWithLive(state)
        ? {
            playback: nextPlayback,
            livePlayback: {
              ...state.livePlayback,
              currentTime: nextTime,
              seekEpoch: state.livePlayback.seekEpoch + 1
            }
          }
        : { playback: nextPlayback }
    }),

  togglePlaybackPlaying: () =>
    set((state) => {
      const isPlaying = !state.playback.isPlaying
      const nextPlayback = { ...state.playback, isPlaying }
      return isPreviewSyncedWithLive(state)
        ? { playback: nextPlayback, livePlayback: { ...state.livePlayback, isPlaying } }
        : { playback: nextPlayback }
    }),

  togglePlaybackMuted: () =>
    set((state) => {
      const isMuted = !state.playback.isMuted
      const nextPlayback = { ...state.playback, isMuted }
      return isPreviewSyncedWithLive(state)
        ? { playback: nextPlayback, livePlayback: { ...state.livePlayback, isMuted } }
        : { playback: nextPlayback }
    }),

  togglePlaybackLooping: () =>
    set((state) => {
      const isLooping = !state.playback.isLooping
      const nextPlayback = { ...state.playback, isLooping }
      return isPreviewSyncedWithLive(state)
        ? { playback: nextPlayback, livePlayback: { ...state.livePlayback, isLooping } }
        : { playback: nextPlayback }
    }),

  setLivePlayback: (partial) =>
    set((state) => {
      const nextLive = { ...state.livePlayback, ...partial }
      return isPreviewSyncedWithLive(state)
        ? { livePlayback: nextLive, playback: { ...state.playback, ...partial } }
        : { livePlayback: nextLive }
    }),

  seekLivePlayback: (time) =>
    set((state) => {
      const nextTime = Math.max(0, time)
      const nextLive = {
        ...state.livePlayback,
        currentTime: nextTime,
        seekEpoch: state.livePlayback.seekEpoch + 1
      }
      return isPreviewSyncedWithLive(state)
        ? {
            livePlayback: nextLive,
            playback: {
              ...state.playback,
              currentTime: nextTime,
              seekEpoch: state.playback.seekEpoch + 1
            }
          }
        : { livePlayback: nextLive }
    }),

  toggleLivePlaybackPlaying: () =>
    set((state) => {
      const isPlaying = !state.livePlayback.isPlaying
      const nextLive = { ...state.livePlayback, isPlaying }
      return isPreviewSyncedWithLive(state)
        ? { livePlayback: nextLive, playback: { ...state.playback, isPlaying } }
        : { livePlayback: nextLive }
    }),

  toggleLivePlaybackMuted: () =>
    set((state) => {
      const isMuted = !state.livePlayback.isMuted
      const nextLive = { ...state.livePlayback, isMuted }
      return isPreviewSyncedWithLive(state)
        ? { livePlayback: nextLive, playback: { ...state.playback, isMuted } }
        : { livePlayback: nextLive }
    }),

  toggleLivePlaybackLooping: () =>
    set((state) => {
      const isLooping = !state.livePlayback.isLooping
      const nextLive = { ...state.livePlayback, isLooping }
      return isPreviewSyncedWithLive(state)
        ? { livePlayback: nextLive, playback: { ...state.playback, isLooping } }
        : { livePlayback: nextLive }
    })
}))

// Progress events are shared. Wait for the invocation result to count saved files,
// since a dropped path may have been skipped or the picker may have been cancelled.
let importingMedia = false
async function importMedia(
  state: MediaState,
  { toast, updateToast }: Parameters<MediaState['importFiles']>[0],
  paths?: string[]
): Promise<void> {
  const { activeCategory, currentFolderId } = state
  const types = {
    loops: 'background',
    videos: 'video',
    images: 'image',
    audio: 'audio',
    recent: undefined,
    themes: undefined,
    slides: undefined
  } as const
  const type = types[activeCategory]
  if (paths ? !paths.length : !type) return
  if (importingMedia) {
    toast('Wait for the current media import to finish.', 'info')
    return
  }
  importingMedia = true
  const id = toast('Preparing media import…', 'info', 0)
  let unsubscribe: (() => void) | undefined
  try {
    unsubscribe = window.api.media.onImportProgress((data) => {
      if (data.phase === 'copying' || data.phase === 'processing')
        updateToast(id, {
          message: `${data.phase === 'copying' ? 'Copying' : 'Processing'} ${data.fileName} (${data.current}/${data.total})…`,
          progress: data.progress
        })
    })
    const response = paths
      ? await window.api.media.importFromPaths(paths, type, currentFolderId)
      : await window.api.media.importFiles(type!, currentFolderId)
    if (!response.success || !response.data)
      throw new Error(response.error?.message || 'Could not import media.')
    const saved = response.data.length
    const skipped = (paths?.length ?? saved) - saved
    const summary = `Imported ${saved} file${saved === 1 ? '' : 's'}.`
    updateToast(id, {
      message: skipped
        ? summary + ` Skipped ${skipped}. Check the file type and selected category.`
        : saved
          ? summary
          : 'Import cancelled.',
      type: skipped ? 'warning' : saved ? 'success' : 'info',
      duration: skipped ? 6000 : saved ? 3000 : 1500,
      progress: undefined
    })
  } catch (error) {
    updateToast(id, {
      message: `Import stopped. ${error instanceof Error ? error.message : String(error)} Check the library before retrying.`,
      type: 'danger',
      duration: 6000,
      progress: undefined
    })
  } finally {
    importingMedia = false
    unsubscribe?.()
    void state.fetchCategoryContents()
  }
}
