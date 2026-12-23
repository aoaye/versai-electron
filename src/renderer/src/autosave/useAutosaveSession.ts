/**
 * Autosave session hook — includes document workspace + recovery (VRS-201).
 */

import { useEffect, useRef } from 'react'
import { useUIStore } from '../stores/uiStore'
import type { AutosaveStatus, ProjectMetadata } from '../../../shared/types'
import {
  useDocumentWorkspaceStore,
  usePresentationStore,
  useServiceFlowStore,
  useSettingsStore
} from '../stores'
import { AutosaveEngine, buildAutosaveSnapshot, classifyItemsChange } from './engine'
import { subscribeToDraftEdits } from '../documents/useRecoveryDraft'
import { buildDocumentRecoverySnapshot } from '../documents/documentRecoveryCapture'
import { enrichWorkspaceLayoutSnapshot } from '../workspace/buildDocumentLayoutSnapshot'

export function useAutosaveSession(opts: {
  activeProjectRef: { current: ProjectMetadata | null }
  onStatus: (status: AutosaveStatus) => void
}): void {
  const { activeProjectRef, onStatus } = opts
  const autosaveEngineRef = useRef<AutosaveEngine | null>(null)
  const onStatusRef = useRef(onStatus)

  useEffect(() => {
    onStatusRef.current = onStatus
  }, [onStatus])

  useEffect(() => {
    let recovery: ReturnType<typeof buildDocumentRecoverySnapshot> | undefined
    const engine = new AutosaveEngine({
      getSnapshot: () => {
        const flow = useServiceFlowStore.getState()
        const presentation = usePresentationStore.getState()
        const settings = useSettingsStore.getState()
        const documentStore = useDocumentWorkspaceStore.getState()
        const workspaceLayout = settings.workspaceLayout
          ? enrichWorkspaceLayoutSnapshot(settings.workspaceLayout)
          : null
        const hasDirtyDocuments = Object.values(documentStore.sessions).some((s) => s.isDirty)
        return buildAutosaveSnapshot({
          project: activeProjectRef.current,
          items: flow.items,
          slidesByItemId: flow.slidesByItemId,
          session: {
            activeId: flow.activeId,
            liveId: flow.liveId,
            activeSlideId: presentation.activeSlideId,
            liveSlideId: presentation.liveSlideId,
            selectedTab: settings.selectedTab,
            panelStates: settings.panelStates,
            workspaceLayout,
            previewSource: presentation.previewSource,
            activeDocumentSessionId: documentStore.activeSessionId
          },
          documentRecovery: hasDirtyDocuments
            ? (recovery ??= buildDocumentRecoverySnapshot())
            : null
        })
      },
      write: (snapshot) => window.api.project.autosave(snapshot),
      onStatus: (status) => onStatusRef.current(status),
      isEnabled: () => useUIStore.getState().isReady
    })
    autosaveEngineRef.current = engine

    let prevFlow = useServiceFlowStore.getState()
    const unsubFlow = useServiceFlowStore.subscribe((state) => {
      if (state.items !== prevFlow.items) {
        engine.schedule(classifyItemsChange(prevFlow.items, state.items))
      } else if (state.slidesByItemId !== prevFlow.slidesByItemId) {
        engine.schedule('debounced')
      } else if (state.activeId !== prevFlow.activeId || state.liveId !== prevFlow.liveId) {
        engine.schedule('immediate')
      }
      prevFlow = state
    })

    let prevPresentation = usePresentationStore.getState()
    const unsubPresentation = usePresentationStore.subscribe((state) => {
      if (
        state.activeSlideId !== prevPresentation.activeSlideId ||
        state.liveSlideId !== prevPresentation.liveSlideId ||
        state.previewSource !== prevPresentation.previewSource
      ) {
        engine.schedule('immediate')
      }
      prevPresentation = state
    })

    let prevSettings = useSettingsStore.getState()
    const unsubSettings = useSettingsStore.subscribe((state) => {
      if (
        state.panelStates !== prevSettings.panelStates ||
        state.selectedTab !== prevSettings.selectedTab ||
        state.workspaceLayout !== prevSettings.workspaceLayout
      ) {
        engine.schedule('debounced')
      }
      prevSettings = state
    })

    const unsubDraft = subscribeToDraftEdits(() => {
      recovery = undefined
      engine.schedule('debounced')
    })
    let prevDocument = useDocumentWorkspaceStore.getState()
    const unsubDocument = useDocumentWorkspaceStore.subscribe((state) => {
      if (state.sessions !== prevDocument.sessions) recovery = undefined
      const prevDirty = Object.values(prevDocument.sessions).some((s) => s.isDirty)
      const nextDirty = Object.values(state.sessions).some((s) => s.isDirty)
      if (
        prevDirty !== nextDirty ||
        state.activeSessionId !== prevDocument.activeSessionId ||
        state.sessionSnapshot !== prevDocument.sessionSnapshot
      ) {
        engine.schedule(prevDirty || nextDirty ? 'immediate' : 'debounced')
      }
      prevDocument = state
    })

    const unsubReady = useUIStore.subscribe((state, previous) => {
      if (
        state.isReady &&
        !previous.isReady &&
        Object.values(useDocumentWorkspaceStore.getState().sessions).some((s) => s.isDirty)
      ) {
        engine.schedule('debounced')
      }
    })
    const flushOnHide = (): void => {
      void autosaveEngineRef.current?.flush()
    }
    window.addEventListener('beforeunload', flushOnHide)

    return () => {
      window.removeEventListener('beforeunload', flushOnHide)
      unsubReady()
      unsubFlow()
      unsubPresentation()
      unsubSettings()
      unsubDraft()
      unsubDocument()
      engine.dispose()
      autosaveEngineRef.current = null
    }
  }, [activeProjectRef])
}
