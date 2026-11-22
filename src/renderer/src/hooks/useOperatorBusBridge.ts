import { useEffect, useRef } from 'react'
import type { OutputMode } from '@shared/types'
import type { ProductionStateSnapshot } from '@shared/productionControl'
import { operatorCommandBus } from '../commands/operatorCommandBus'

export interface OperatorBusBridgeDeps {
  presentPreview: () => void
  nextSlide: () => void
  prevSlide: () => void
  setBlackout: (active: boolean) => void
  setLogoOnly: (active: boolean) => void
  setClear: () => void
  setOutputMode: (mode: OutputMode) => void
  toggleFreeze?: () => void
  isBlackout: boolean
  isLogoOnly: boolean
  isClear: boolean
  undo: () => void
  redo: () => void
  liveItemId: string | null
  liveSlideId: string | null
  previewItemId: string | null
  previewSlideId: string | null
  outputMode: OutputMode
  agendaItemIds: string[]
  slideIdsByItem: Record<string, string[]>
}

/**
 * Connects the renderer OperatorCommandBus to main-process Local Control / MIDI dispatch
 * and keeps the main-process ProductionStateSnapshot synchronized with live store state.
 */
export function useOperatorBusBridge(deps: OperatorBusBridgeDeps): void {
  const depsRef = useRef(deps)
  useEffect(() => {
    depsRef.current = deps
  })

  useEffect(() => {
    const unregister = operatorCommandBus.registerHandlers({
      'live.take': () => depsRef.current.presentPreview(),
      'live.next': () => depsRef.current.nextSlide(),
      'live.previous': () => depsRef.current.prevSlide(),
      'live.clear': () => {
        if (depsRef.current.isClear) {
          depsRef.current.setOutputMode('live')
        } else {
          depsRef.current.setClear()
        }
      },
      'live.blackout': (cmd) => {
        const nextActive =
          typeof cmd.params?.active === 'boolean' ? cmd.params.active : !depsRef.current.isBlackout
        depsRef.current.setBlackout(nextActive)
      },
      'live.logo': (cmd) => {
        const nextActive =
          typeof cmd.params?.active === 'boolean' ? cmd.params.active : !depsRef.current.isLogoOnly
        depsRef.current.setLogoOnly(nextActive)
      },
      'live.freeze': () => {
        depsRef.current.toggleFreeze?.()
      },
      'app.undo': () => depsRef.current.undo(),
      'app.redo': () => depsRef.current.redo()
    })

    const busApi = window.api.operatorBus
    const unsubDispatch = busApi?.onDispatch(({ requestId, request }) => {
      void operatorCommandBus
        .dispatch({
          commandId: request.commandId,
          params: request.params,
          target: request.target,
          source: request.source,
          correlationId: request.correlationId,
          idempotencyKey: request.idempotencyKey
        })
        .then((result) => {
          busApi.sendResult(requestId, result)
        })
    })

    return () => {
      unsubDispatch?.()
      unregister()
    }
  }, [])

  useEffect(() => {
    const busApi = window.api.operatorBus
    if (!busApi) return
    const patch: Partial<ProductionStateSnapshot> = {
      liveItemId: deps.liveItemId,
      liveSlideId: deps.liveSlideId,
      previewItemId: deps.previewItemId,
      previewSlideId: deps.previewSlideId,
      outputMode: deps.outputMode,
      agendaItemIds: deps.agendaItemIds,
      slideIdsByItem: deps.slideIdsByItem
    }
    void busApi.syncState(patch)
  }, [
    deps.liveItemId,
    deps.liveSlideId,
    deps.previewItemId,
    deps.previewSlideId,
    deps.outputMode,
    deps.agendaItemIds,
    deps.slideIdsByItem
  ])
}
