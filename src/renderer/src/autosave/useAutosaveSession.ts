import { useEffect, useRef } from 'react'
import type { AutosaveStatus, ProjectMetadata } from '../../../shared/types'
import { usePresentationStore, useServiceFlowStore, useSettingsStore } from '../stores'
import { AutosaveEngine, buildAutosaveSnapshot, classifyItemsChange } from './engine'

export function useAutosaveSession(opts: {
  activeProject: ProjectMetadata | null
  onStatus: (status: AutosaveStatus) => void
}): void {
  const { activeProject, onStatus } = opts
  const activeProjectRef = useRef<ProjectMetadata | null>(activeProject)
  const autosaveEngineRef = useRef<AutosaveEngine | null>(null)
  const onStatusRef = useRef(onStatus)

  useEffect(() => {
    onStatusRef.current = onStatus
  }, [onStatus])

  useEffect(() => {
    activeProjectRef.current = activeProject
  }, [activeProject])

  useEffect(() => {
    const engine = new AutosaveEngine({
      getSnapshot: () => {
        const flow = useServiceFlowStore.getState()
        const presentation = usePresentationStore.getState()
        const settings = useSettingsStore.getState()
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
            workspaceLayout: settings.workspaceLayout
          }
        })
      },
      write: (snapshot) => window.api.project.autosave(snapshot),
      onStatus: (status) => onStatusRef.current(status),
      isEnabled: () => true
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
        state.liveSlideId !== prevPresentation.liveSlideId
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

    const flushOnHide = (): void => {
      void autosaveEngineRef.current?.flush()
    }
    window.addEventListener('beforeunload', flushOnHide)

    return () => {
      window.removeEventListener('beforeunload', flushOnHide)
      unsubFlow()
      unsubPresentation()
      unsubSettings()
      engine.dispose()
      autosaveEngineRef.current = null
    }
  }, [])
}
