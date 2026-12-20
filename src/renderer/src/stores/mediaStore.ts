import { clipTime, type Clip } from '../../../shared/clip'
import { create } from 'zustand'
import { mediaPathsMatch } from '../../../shared/mediaPath'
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
  clip?: Clip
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
  clips: Map<string, Clip>
  configureClip: (clip?: Clip) => void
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
  createFolder: (name: string) => Promise<boolean>
  deleteFolder: (id: string) => Promise<boolean>
  renameFolder: (id: string, name: string) => Promise<boolean>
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
  deleteItem: (id: string) => Promise<boolean>
  renameItem: (id: string, title: string) => Promise<boolean>
  reprocessMetadata: (id: string) => Promise<boolean>
  updateOptions: (
    id: string,
    loop: boolean,
    preload: 'auto' | 'metadata' | 'none'
  ) => Promise<boolean>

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
  return mediaPathsMatch(state.previewBackgroundMedia, state.liveBackgroundMedia)
}

function initialPlayback(state: MediaState, path: string, preview: boolean): MediaPlaybackState {
  const match = (item: MediaInfo): boolean => mediaPathsMatch(item.filePath, path)
  const item = state.mediaList.find(match) ?? state.recentUploads.find(match)
  const clip = state.clips?.get(path)
  const background = item?.mediaType === 'background'
  return {
    ...createDefaultPlayback(),
    ...(clip ? { clip, currentTime: clip.start } : {}),
    isLooping: item?.loop != null ? Boolean(item.loop) : background,
    isMuted: preview || background
  }
}

async function commitMediaChange(
  write: () => Promise<{ success: boolean }>,
  refresh: () => Promise<void>
): Promise<boolean> {
  try {
    if (!(await write()).success) return false
    await refresh()
    return true
  } catch (error) {
    console.error('Media change failed:', error)
    return false
  }
}

export const useMediaStore = create<MediaState>((set, get) => ({
  clips: new Map(),
  configureClip: (clip) =>
    set((state) => {
      if (!state.previewBackgroundMedia || isPreviewSyncedWithLive(state)) return state
      const clips = new Map(state.clips)
      if (clip) clips.set(state.previewBackgroundMedia, clip)
      else clips.delete(state.previewBackgroundMedia)
      return {
        clips,
        playback: {
          ...state.playback,
          clip,
          currentTime: clip?.start ?? 0,
          seekEpoch: state.playback.seekEpoch + 1,
          isPlaying: false
        }
      }
    }),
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

    if (!mediaType) return false
    return commitMediaChange(
      () => window.api.media.createFolder(name, mediaType, currentFolderId),
      get().fetchCategoryContents
    )
  },

  deleteFolder: (id) =>
    commitMediaChange(() => window.api.media.deleteFolder(id), get().fetchCategoryContents),

  renameFolder: (id, name) =>
    commitMediaChange(() => window.api.media.renameFolder(id, name), get().fetchCategoryContents),

  importFiles: async (toasts) => importMedia(get(), toasts),
  importFromPaths: async (paths, toasts) => importMedia(get(), toasts, paths),

  deleteItem: (id) =>
    commitMediaChange(() => window.api.media.deleteItem(id), get().fetchCategoryContents),

  renameItem: (id, title) =>
    commitMediaChange(() => window.api.media.renameItem(id, title), get().fetchCategoryContents),

  reprocessMetadata: (id) =>
    commitMediaChange(() => window.api.media.reprocessMetadata(id), get().fetchCategoryContents),

  updateOptions: (id, loop, preload) =>
    commitMediaChange(
      () => window.api.media.updateOptions(id, loop, preload),
      get().fetchCategoryContents
    ),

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

    const state = get()
    // Reopening the on-air clip should adopt its current transport, never restart it.
    set({
      previewBackgroundMedia,
      playback: mediaPathsMatch(previewBackgroundMedia, state.liveBackgroundMedia)
        ? { ...state.livePlayback }
        : initialPlayback(state, previewBackgroundMedia, true)
    })
  },
  setLiveBackgroundMedia: (liveBackgroundMedia) =>
    set((state) => {
      if (!liveBackgroundMedia) {
        return {
          liveBackgroundMedia: '',
          livePlayback: { ...state.livePlayback, isPlaying: false }
        }
      }
      if (mediaPathsMatch(state.liveBackgroundMedia, liveBackgroundMedia)) return state
      const livePlayback = initialPlayback(state, liveBackgroundMedia, false)
      return {
        liveBackgroundMedia,
        livePlayback,
        ...(mediaPathsMatch(state.previewBackgroundMedia, liveBackgroundMedia)
          ? { playback: { ...livePlayback, seekEpoch: state.playback.seekEpoch + 1 } }
          : {})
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
      const nextTime = clipTime(time, state.playback.clip)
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

  togglePlaybackPlaying: () => {
    const p = get().playback
    if (!p.isPlaying && p.clip && p.currentTime >= p.clip.end - 0.001)
      get().seekPlayback(p.clip.start)
    get().setPlayback({ isPlaying: !p.isPlaying })
  },
  togglePlaybackMuted: () => get().setPlayback({ isMuted: !get().playback.isMuted }),
  togglePlaybackLooping: () => get().setPlayback({ isLooping: !get().playback.isLooping }),

  setLivePlayback: (partial) =>
    set((state) => {
      const nextLive = { ...state.livePlayback, ...partial }
      return isPreviewSyncedWithLive(state)
        ? { livePlayback: nextLive, playback: { ...state.playback, ...partial } }
        : { livePlayback: nextLive }
    }),

  seekLivePlayback: (time) =>
    set((state) => {
      const nextTime = clipTime(time, state.livePlayback.clip)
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

  toggleLivePlaybackPlaying: () => {
    const p = get().livePlayback
    if (!p.isPlaying && p.clip && p.currentTime >= p.clip.end - 0.001)
      get().seekLivePlayback(p.clip.start)
    get().setLivePlayback({ isPlaying: !p.isPlaying })
  },
  toggleLivePlaybackMuted: () => get().setLivePlayback({ isMuted: !get().livePlayback.isMuted }),
  toggleLivePlaybackLooping: () =>
    get().setLivePlayback({ isLooping: !get().livePlayback.isLooping })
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
