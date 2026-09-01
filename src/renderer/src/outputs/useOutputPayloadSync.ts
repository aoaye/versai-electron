import { useEffect } from 'react'
import {
  useMediaStore,
  useOutputStore,
  usePresentationStore,
  useServiceFlowStore,
  useSettingsStore
} from '../stores'
import { useStageRuntimeStore } from '../stores/stageRuntimeStore'
import { syncOutputPayloads } from './syncOutputPayloads'

export function useOutputPayloadSync(): void {
  useEffect(() => {
    const unsubOutput = useOutputStore.subscribe(syncOutputPayloads)
    const unsubMedia = useMediaStore.subscribe(syncOutputPayloads)
    const unsubPres = usePresentationStore.subscribe(syncOutputPayloads)
    const unsubSettings = useSettingsStore.subscribe(syncOutputPayloads)
    const unsubFlow = useServiceFlowStore.subscribe(syncOutputPayloads)
    const unsubRuntime = useStageRuntimeStore.subscribe(syncOutputPayloads)
    const unsubNdiWindow = window.api.ndi?.onStreamWindowReady?.(() => {
      syncOutputPayloads()
    })

    syncOutputPayloads()

    return () => {
      unsubOutput()
      unsubMedia()
      unsubPres()
      unsubSettings()
      unsubFlow()
      unsubRuntime()
      unsubNdiWindow?.()
    }
  }, [])
}
