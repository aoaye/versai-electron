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
    const unsubOutput = useOutputStore.subscribe(syncOutputPayloads)
    const unsubMedia = useMediaStore.subscribe(syncOutputPayloads)
    const unsubPres = usePresentationStore.subscribe(syncOutputPayloads)
    const unsubSettings = useSettingsStore.subscribe(syncOutputPayloads)
    const unsubFlow = useServiceFlowStore.subscribe(syncOutputPayloads)
    const unsubRuntime = useStageRuntimeStore.subscribe(syncOutputPayloads)
    const unsubChord = subscribeStageChordContextCache(syncOutputPayloads)
    const unsubNdiWindow = window.api.ndi?.onStreamWindowReady?.(() => {
      syncOutputPayloads()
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
      unsubOutput()
      unsubMedia()
      unsubPres()
      unsubSettings()
      unsubFlow()
      unsubRuntime()
      unsubChord()
      unsubLyric?.()
      unsubNdiWindow?.()
    }
  }, [])
}
