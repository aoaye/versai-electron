import { create } from 'zustand'
import { ToastType, ToastItem } from '../components/ui/Toast'

export interface BibleTranslation {
  id: string
  name: string
  language: string
  createdAt: Date
  updatedAt: Date
}

export interface BibleState {
  installedBibles: BibleTranslation[]
  loading: boolean
  activeTranslationId: string | null

  fetchInstalled: () => Promise<void>
  installTranslation: (toastApi: {
    toast: (message: string, type?: ToastType, duration?: number) => string
    updateToast: (id: string, updates: Partial<Omit<ToastItem, 'id'>>) => void
  }) => Promise<void>
  uninstallTranslation: (
    id: string,
    toastApi: { toast: (message: string, type?: ToastType) => void }
  ) => Promise<void>
  setActiveTranslationId: (id: string | null) => void
}

// Track active task toast IDs
const activeTasksToasts = new Map<string, string>()

export const useBibleStore = create<BibleState>((set, get) => {
  // Register the background installation progress listener
  if (window.api && window.api.bible) {
    window.api.bible.onInstallProgress((data) => {
      const storeState = useBibleStore.getState()
      if (data.status === 'completed') {
        storeState.fetchInstalled()
      }
    })
  }

  return {
    installedBibles: [],
    loading: false,
    activeTranslationId: null,

    fetchInstalled: async () => {
      set({ loading: true })
      try {
        const res = await window.api.bible.getInstalled()
        if (res.success && res.data) {
          const list = res.data
          set({
            installedBibles: list,
            activeTranslationId: get().activeTranslationId || (list[0]?.id ?? null),
            loading: false
          })
        } else {
          set({ loading: false })
        }
      } catch (err) {
        console.error('Failed to fetch installed Bibles:', err)
        set({ loading: false })
      }
    },

    installTranslation: async (toastApi) => {
      const taskId = `install-task-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
      // Spawn persistent starting toast
      const toastId = toastApi.toast('Starting installation...', 'info', 0)
      activeTasksToasts.set(taskId, toastId)

      // Set up local callback for this specific task BEFORE starting install
      const removeListener = window.api.bible.onInstallProgress((progressData) => {
        if (progressData.taskId !== taskId) return

        if (progressData.status === 'installing') {
          toastApi.updateToast(toastId, {
            message: `Installing ${progressData.name} (${progressData.progress}%)...`,
            progress: progressData.progress
          })
        } else if (progressData.status === 'completed') {
          toastApi.updateToast(toastId, {
            message: `Installed ${progressData.name} successfully!`,
            type: 'success',
            progress: 100,
            duration: 3000
          })
          get().fetchInstalled()
          removeListener()
        } else if (progressData.status === 'failed') {
          toastApi.updateToast(toastId, {
            message: `Installation of ${progressData.name} failed: ${progressData.error}`,
            type: 'danger',
            progress: undefined,
            duration: 5000
          })
          removeListener()
        }
      })

      try {
        const res = await window.api.bible.install(taskId)
        if (!res.success) {
          removeListener()
          if (res.error?.message === 'Canceled') {
            toastApi.updateToast(toastId, {
              message: 'Installation canceled',
              type: 'warning',
              progress: undefined,
              duration: 2000
            })
          } else {
            toastApi.updateToast(toastId, {
              message: `Installation failed: ${res.error?.message}`,
              type: 'danger',
              progress: undefined,
              duration: 4000
            })
          }
          return
        }
      } catch (err: unknown) {
        removeListener()
        const message = err instanceof Error ? err.message : String(err)
        toastApi.updateToast(toastId, {
          message: `Failed to start installation: ${message}`,
          type: 'danger',
          progress: undefined,
          duration: 4000
        })
      }
    },

    uninstallTranslation: async (id, toastApi) => {
      try {
        const res = await window.api.bible.uninstall(id)
        if (res.success) {
          toastApi.toast(`Uninstalled translation successfully`, 'success')

          // Reset active translation if it was deleted
          const currentBibles = get().installedBibles.filter((b) => b.id !== id)
          set({
            installedBibles: currentBibles,
            activeTranslationId:
              get().activeTranslationId === id
                ? (currentBibles[0]?.id ?? null)
                : get().activeTranslationId
          })
        } else {
          toastApi.toast(`Failed to uninstall: ${res.error?.message}`, 'danger')
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err)
        toastApi.toast(`Uninstall error: ${message}`, 'danger')
      }
    },

    setActiveTranslationId: (id) => {
      set({ activeTranslationId: id })
    }
  }
})
