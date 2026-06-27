import { create } from 'zustand'
import { MediaFolder, MediaInfo } from '../../../shared/types'
import { ToastType, ToastItem } from '../components/ui/Toast'

export interface MediaState {
  activeCategory: 'loops' | 'themes' | 'slides' | 'videos' | 'images' | 'audio' | 'recent'
  currentFolderId: string | null
  folders: MediaFolder[]
  mediaList: MediaInfo[]
  recentUploads: MediaInfo[]
  breadcrumbs: { id: string | null; name: string }[]
  loading: boolean

  setActiveCategory: (
    category: 'loops' | 'themes' | 'slides' | 'videos' | 'images' | 'audio' | 'recent'
  ) => void
  setCurrentFolderId: (folderId: string | null) => void
  setBreadcrumbs: (breadcrumbs: { id: string | null; name: string }[]) => void
  navigateToFolder: (id: string | null, name: string) => void
  navigateUp: () => void
  fetchCategoryContents: () => Promise<void>
  fetchRecentUploads: (limit?: number) => Promise<void>
  createFolder: (name: string) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
  renameFolder: (id: string, name: string) => Promise<void>
  importFiles: (toastApi: {
    toast: (message: string, type?: ToastType, duration?: number) => string
    updateToast: (id: string, updates: Partial<Omit<ToastItem, 'id'>>) => void
  }) => Promise<void>
  deleteItem: (id: string) => Promise<void>
  renameItem: (id: string, title: string) => Promise<void>
  reprocessMetadata: (id: string) => Promise<void>
  updateOptions: (id: string, loop: boolean, preload: 'auto' | 'metadata' | 'none') => Promise<void>

  previewBackgroundMedia: string
  liveBackgroundMedia: string
  setPreviewBackgroundMedia: (media: string) => void
  setLiveBackgroundMedia: (media: string) => void
  goLiveBackgroundMedia: () => void
}

export const useMediaStore = create<MediaState>((set, get) => ({
  activeCategory: 'loops',
  currentFolderId: null,
  folders: [],
  mediaList: [],
  recentUploads: [],
  breadcrumbs: [{ id: null, name: 'Root' }],
  loading: false,

  previewBackgroundMedia: '',
  liveBackgroundMedia: '',

  setActiveCategory: (activeCategory) => {
    set({
      activeCategory,
      currentFolderId: null,
      breadcrumbs: [{ id: null, name: 'Root' }],
      folders: [],
      mediaList: []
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

  importFiles: async (toastApi) => {
    const { activeCategory, currentFolderId } = get()
    let mediaType: 'image' | 'video' | 'audio' | 'background' | null = null
    if (activeCategory === 'loops') mediaType = 'background'
    else if (activeCategory === 'videos') mediaType = 'video'
    else if (activeCategory === 'images') mediaType = 'image'
    else if (activeCategory === 'audio') mediaType = 'audio'

    if (!mediaType) return

    // Spawn a persistent progress toast (duration=0 means it stays until updated)
    const toastId = toastApi.toast('Preparing import...', 'info', 0)

    // Listen for per-file progress events from the main process
    const removeListener = window.api.media.onImportProgress((data) => {
      if (data.phase === 'complete') {
        toastApi.updateToast(toastId, {
          message: `Imported ${data.total} file${data.total !== 1 ? 's' : ''} successfully`,
          type: 'success',
          progress: 100,
          duration: 3000
        })
        removeListener()
        get().fetchCategoryContents()
      } else if (data.phase === 'copying') {
        toastApi.updateToast(toastId, {
          message: `Copying "${data.fileName}" (${data.current}/${data.total})…`,
          progress: data.progress
        })
      } else if (data.phase === 'processing') {
        toastApi.updateToast(toastId, {
          message: `Processing "${data.fileName}" (${data.current}/${data.total})…`,
          progress: data.progress
        })
      }
    })

    try {
      const res = await window.api.media.importFiles(mediaType, currentFolderId)
      if (!res.success) {
        removeListener()
        toastApi.updateToast(toastId, {
          message: res.error?.message || 'Import failed',
          type: 'danger',
          progress: undefined,
          duration: 4000
        })
      } else if (res.data && res.data.length === 0) {
        // User cancelled the dialog
        removeListener()
        toastApi.updateToast(toastId, {
          message: 'Import cancelled',
          type: 'warning',
          progress: undefined,
          duration: 2000
        })
      }
    } catch (e) {
      removeListener()
      const message = e instanceof Error ? e.message : String(e)
      toastApi.updateToast(toastId, {
        message: `Import error: ${message}`,
        type: 'danger',
        progress: undefined,
        duration: 4000
      })
      console.error('Failed to import files:', e)
    }
  },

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

  setPreviewBackgroundMedia: (previewBackgroundMedia) => set({ previewBackgroundMedia }),
  setLiveBackgroundMedia: (liveBackgroundMedia) => set({ liveBackgroundMedia }),
  goLiveBackgroundMedia: () =>
    set((state) => ({ liveBackgroundMedia: state.previewBackgroundMedia }))
}))
