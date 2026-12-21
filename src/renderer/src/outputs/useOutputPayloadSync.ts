import { useEffect } from 'react'
import {
  useMediaStore,
  useOutputStore,
  usePresentationStore,
  useServiceFlowStore,
  useSettingsStore
} from '../stores'
import { useStageRuntimeStore } from '../stores/stageRuntimeStore'
import {
  applyLyricTrackingSnapshotToStageChordCache,
  subscribeStageChordContextCache
} from './stageChordContextCache'
import { syncOutputPayloads } from './syncOutputPayloads'

export function useOutputPayloadSync(): void {
  useEffect(() => {
    let rafId: number | null = null
    let disposed = false

    const scheduleSync = (): void => {
      if (disposed || rafId !== null) return
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => {
          rafId = null
          if (!disposed) {
            syncOutputPayloads()
          }
        })
      } else {
        syncOutputPayloads()
      }
    }

    const unsubOutput = useOutputStore.subscribe((state, prev) => {
      if (
        state.testUntil !== prev.testUntil ||
        state.isBlackout !== prev.isBlackout ||
        state.isLogoOnly !== prev.isLogoOnly ||
        state.isClear !== prev.isClear ||
        state.isFrozen !== prev.isFrozen ||
        state.frozenSnapshot !== prev.frozenSnapshot ||
        state.liveOutputText !== prev.liveOutputText ||
        state.stageNotice !== prev.stageNotice ||
        state.openOutputWindows !== prev.openOutputWindows
      ) {
        scheduleSync()
      }
    })

    const unsubMedia = useMediaStore.subscribe((state, prev) => {
      const lp = state.livePlayback
      const prevLp = prev.livePlayback
      const livePlaybackChanged =
        lp.isPlaying !== prevLp.isPlaying ||
        lp.isMuted !== prevLp.isMuted ||
        lp.isLooping !== prevLp.isLooping ||
        lp.seekEpoch !== prevLp.seekEpoch ||
        lp.duration !== prevLp.duration
      if (state.liveBackgroundMedia !== prev.liveBackgroundMedia || livePlaybackChanged) {
        scheduleSync()
      }
    })

    const unsubPres = usePresentationStore.subscribe((state, prev) => {
      if (
        state.lyricStep !== prev.lyricStep ||
        state.liveSlideId !== prev.liveSlideId ||
        state.liveSlides !== prev.liveSlides
      ) {
        scheduleSync()
      }
    })

    const unsubSettings = useSettingsStore.subscribe((state, prev) => {
      if (
        state.defaultTransition !== prev.defaultTransition ||
        state.defaultTransitionDuration !== prev.defaultTransitionDuration ||
        state.scriptureVerseLayout !== prev.scriptureVerseLayout ||
        state.churchLogoPath !== prev.churchLogoPath ||
        state.defaultPresentationFont !== prev.defaultPresentationFont ||
        state.outputs !== prev.outputs ||
        state.displayTemplates !== prev.displayTemplates ||
        state.displayTemplateAssignments !== prev.displayTemplateAssignments ||
        state.stageProfiles !== prev.stageProfiles ||
        state.stageRoutes !== prev.stageRoutes ||
        state.secondaryTranslationId !== prev.secondaryTranslationId ||
        state.audioRouting !== prev.audioRouting
      ) {
        scheduleSync()
      }
    })

    const unsubFlow = useServiceFlowStore.subscribe((state, prev) => {
      if (state.liveId !== prev.liveId || state.liveItem !== prev.liveItem) {
        scheduleSync()
      }
    })

    const unsubRuntime = useStageRuntimeStore.subscribe((state, prev) => {
      if (
        state.countdownDisplay.isActive !== prev.countdownDisplay.isActive ||
        state.countdownDisplay.secondsLeft !== prev.countdownDisplay.secondsLeft ||
        state.message !== prev.message ||
        state.serviceMs !== prev.serviceMs
      ) {
        scheduleSync()
      }
    })

    const unsubChord = subscribeStageChordContextCache(scheduleSync)
    const unsubNdiWindow = window.api.ndi?.onStreamWindowReady?.(() => {
      syncOutputPayloads()
    })
    const unsubOutputWindow = window.api.window?.onOutputWindowReady?.(() => {
      syncOutputPayloads()
    })
    let windowsChanged = false
    const unsubOpenWindows = window.api.window?.onOutputWindowsChanged?.((windows) => {
      windowsChanged = true
      useOutputStore.getState().setOpenOutputWindows(windows)
    })
    void window.api.window
      ?.getOpenOutputWindows?.()
      .then((res) => {
        if (!disposed && !windowsChanged && res.success && res.data) {
          useOutputStore.getState().setOpenOutputWindows(res.data)
        }
      })
      .catch((error: unknown) => {
        if (!disposed) console.warn('Could not read initial output window state.', error)
      })

    const lyricApi = window.api?.lyricTracking
    let unsubLyric: (() => void) | undefined
    if (lyricApi?.onSnapshot) {
      unsubLyric = lyricApi.onSnapshot((snapshot) => {
        applyLyricTrackingSnapshotToStageChordCache(snapshot)
      })
      void lyricApi.getSnapshot?.().then((result) => {
        if (result.success && result.data) {
          applyLyricTrackingSnapshotToStageChordCache(result.data)
        }
      })
    }

    syncOutputPayloads()

    return () => {
      disposed = true
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId)
      }
      unsubOutput()
      unsubMedia()
      unsubPres()
      unsubSettings()
      unsubFlow()
      unsubRuntime()
      unsubChord()
      unsubLyric?.()
      unsubNdiWindow?.()
      unsubOutputWindow?.()
      unsubOpenWindows?.()
    }
  }, [])
}
