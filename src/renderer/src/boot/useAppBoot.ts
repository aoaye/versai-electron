import { useUIStore } from '../stores/uiStore'
import { useEffect, useRef } from 'react'
import type {
  AutosaveProbeSummary,
  AutosaveSnapshot,
  ProjectData,
  ProjectItem,
  ProjectMetadata
} from '../../../shared/types'
import type { ToastType } from '../components/ui/Toast'
import { diagLog, sampleMemoryUsage } from '../diagnostics/log'
import { formatMemorySample, readJsHeapMemory } from './perfMetrics'
import { createStartupTiming } from './startupTiming'
import { mergeAudienceDisplayId, openEnabledOutputWindows } from '../outputs/openEnabledOutputs'
import { applySessionRestore } from '../autosave'
import {
  usePresentationStore,
  useScriptureStore,
  useServiceFlowStore,
  useSettingsStore,
  useServiceEventStore
} from '../stores'

/** Shared boot clock for VRS-067 timing diagnostics (signalReady vs last-project). */
const startupTiming = createStartupTiming()

let deferredOutputsScheduled = false

/** Open enabled output windows once after operator-ready (idle), not on settings hydrate. */
export function scheduleDeferredEnabledOutputs(): void {
  if (deferredOutputsScheduled) return
  deferredOutputsScheduled = true

  const run = (): void => {
    const current = useSettingsStore.getState()
    void openEnabledOutputWindows(current.outputs, {
      stageRoutes: current.stageRoutes,
      stageProfiles: current.stageProfiles,
      updateAudienceDisplayId: async (displayId) => {
        const outs = useSettingsStore.getState().outputs
        if (!outs) return
        await useSettingsStore.getState().updateSettings({
          outputs: mergeAudienceDisplayId(outs, displayId)
        })
      }
    })
  }

  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  }
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout: 5000 })
  } else {
    setTimeout(run, 2500)
  }
}

export function resetDeferredEnabledOutputsForTests(): void {
  deferredOutputsScheduled = false
}

export interface CrashRecoveryDialogState {
  isOpen: boolean
  draftCount?: number
  summary?: AutosaveProbeSummary
  onRestore?: () => void
  onDiscard?: () => void
}

export function useAppBoot(opts: {
  fetchInstalled: () => void
  activeProjectId: string | undefined
  onProjectOpenSuccess: (data: ProjectData) => void
  planGeneration?: () => number
  setItems: (items: ProjectItem[], skipHistory?: boolean) => void
  setHasUnsavedChanges: (dirty: boolean) => void
  setActiveProject: (project: ProjectMetadata | null) => void
  setCrashRecoveryDialog: (
    state: CrashRecoveryDialogState | ((prev: CrashRecoveryDialogState) => CrashRecoveryDialogState)
  ) => void
  setIsLaunchModalOpen: (open: boolean) => void
  setIsNewProjectModalOpen: (open: boolean) => void
  setIsOpeningProject: (open: boolean) => void
  toast: (message: string, type?: ToastType) => void
}): void {
  const {
    fetchInstalled,
    activeProjectId,
    onProjectOpenSuccess,
    planGeneration,
    setItems,
    setHasUnsavedChanges,
    setActiveProject,
    setCrashRecoveryDialog,
    setIsLaunchModalOpen,
    setIsNewProjectModalOpen,
    setIsOpeningProject,
    toast
  } = opts

  useEffect(() => {
    const timer = setTimeout(() => {
      const signalReadyMs = startupTiming.mark('signal_ready_ms')
      diagLog.info('system', 'signal_ready_ms', { signal_ready_ms: signalReadyMs })
      window.api.app.signalReady()
    }, 500)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (activeProjectId) {
      useScriptureStore.getState().loadRecentsForProject(activeProjectId)
    }
  }, [activeProjectId])

  const hasInitialized = useRef(false)
  useEffect(() => {
    if (hasInitialized.current) return
    hasInitialized.current = true

    const promptCrashRecovery = (
      draftCount: number,
      summary?: AutosaveProbeSummary
    ): Promise<'restore' | 'discard'> =>
      new Promise((resolve) => {
        setCrashRecoveryDialog({
          isOpen: true,
          summary,
          draftCount,
          onRestore: () => {
            setCrashRecoveryDialog({ isOpen: false })
            resolve('restore')
          },
          onDiscard: () => {
            setCrashRecoveryDialog({ isOpen: false })
            resolve('discard')
          }
        })
      })

    const initializeApp = async (): Promise<void> => {
      const generation = planGeneration?.()
      await useSettingsStore.getState().loadSettings()
      await fetchInstalled()
      const currentSettings = useSettingsStore.getState()
      if (currentSettings.autoUpdate) {
        void window.api.app
          .checkForUpdates()
          .then((result) => {
            if (result.success && result.data?.status === 'available')
              toast(
                'VersAI ' + result.data.version + ' is available. Open Help to review updates.',
                'info'
              )
          })
          .catch(() => diagLog.info('system', 'startup_update_check_unavailable', {}))
      }
      const settingsMs = startupTiming.mark('boot_settings_ms')
      const operatorReadyMs = startupTiming.mark('operator_ready_ms')
      const mem = await sampleMemoryUsage()
      diagLog.info('system', 'operator_ready_ms', {
        operator_ready_ms: operatorReadyMs,
        boot_settings_ms: settingsMs,
        ...(mem ? formatMemorySample({ ...mem, ...readJsHeapMemory() }) : {})
      })

      const openRun = await useServiceEventStore.getState().hydrateOpenRun()
      if (openRun?.status === 'INTERRUPTED') {
        useServiceEventStore
          .getState()
          .setFallbackNotice(
            'A previous service was interrupted. End or discard it before starting a new one.'
          )
      }

      scheduleDeferredEnabledOutputs()

      const probeRes = await window.api.project.probeAutosave()
      if (generation !== planGeneration?.()) return
      if (!probeRes.success) throw new Error('Recovery probe failed')
      if (probeRes.data?.needsRecovery && probeRes.data.snapshot) {
        const snapshot: AutosaveSnapshot = probeRes.data.snapshot
        const choice = await promptCrashRecovery(
          snapshot.documentRecovery?.sessions.filter((s) => s.isDirty && s.draft?.payload).length ??
            0,
          probeRes.data.summary
        )
        if (choice === 'restore') {
          setItems([], true)
          const failed: string[] = []
          await applySessionRestore(snapshot, {
            onFailedDrafts: (titles) => failed.push(...titles),
            setActiveProject,
            addRecentProject: (project) => {
              void useSettingsStore.getState().addRecentProject(project)
            },
            clearHistory: () => useServiceFlowStore.getState().clearHistory(),
            replaceAllSlides: (record) => useServiceFlowStore.getState().replaceAllSlides(record),
            setItems: (nextItems, skipHistory) =>
              useServiceFlowStore.getState().setItems(nextItems as ProjectItem[], skipHistory),
            setActiveId: (id) => useServiceFlowStore.getState().setActiveId(id),
            clearTransientPreviewSlides: () =>
              usePresentationStore.getState().clearTransientPreviewSlides(),
            setActiveSlideId: (id) => usePresentationStore.getState().setActiveSlideId(id),
            setPreviewSource: (source) => usePresentationStore.getState().setPreviewSource(source),
            updateSettings: (partial) => useSettingsStore.getState().updateSettings(partial),
            setHasUnsavedChanges
          })
          if (failed.length) {
            toast(
              'Session partly restored. Could not open ' +
                failed.length +
                (failed.length === 1 ? ' draft (' : ' drafts (') +
                failed.join(', ') +
                '). Check the library for saved versions.',
              'danger'
            )
            return
          }
          // Keep the last good slot until another write or a clean shutdown.
          toast(
            `Restored session${probeRes.data.summary?.projectName ? `: ${probeRes.data.summary.projectName}` : ''}`,
            'success'
          )
          return
        }
        const discarded = await window.api.project.discardAutosave()
        if (!discarded.success) throw new Error('Could not discard recovery')
      }

      if (generation !== planGeneration?.()) return
      setItems([], true)

      if (currentSettings.startupBehavior === 'last-project') {
        const lastProject = currentSettings.recentProjects?.[0]
        if (lastProject) {
          setIsOpeningProject(true)
          toast('Opening plan…', 'info')
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          })
          const openStarted = performance.now()
          try {
            const res = await window.api.project.open(lastProject.path)
            if (generation !== planGeneration?.()) return
            const lastProjectMs = Math.round(performance.now() - openStarted)
            diagLog.info('system', 'last_project_ms', { last_project_ms: lastProjectMs })
            if (res.success && res.data) {
              onProjectOpenSuccess(res.data)
              toast(`Opened last plan: ${res.data.metadata.name}`, 'success')
            } else {
              toast(res.error?.message || 'Could not open the last plan', 'danger')
              setIsLaunchModalOpen(true)
            }
          } finally {
            setIsOpeningProject(false)
          }
        } else {
          toast('No recent plan found.', 'info')
          setIsLaunchModalOpen(true)
        }
      } else if (currentSettings.startupBehavior === 'new-project') {
        setIsNewProjectModalOpen(true)
      } else {
        setIsLaunchModalOpen(true)
      }
    }

    useUIStore.getState().setReady(false)
    void initializeApp().then(
      () => useUIStore.getState().setReady(true),
      () => {
        // Do not overwrite an unreadable slot with a partially initialized session.
        toast(
          'Startup could not finish. Recovery is paused. Save work manually and restart VersAI.',
          'danger'
        )
        setIsLaunchModalOpen(true)
      }
    )
  }, [
    fetchInstalled,
    onProjectOpenSuccess,
    planGeneration,
    setItems,
    toast,
    setActiveProject,
    setHasUnsavedChanges,
    setCrashRecoveryDialog,
    setIsLaunchModalOpen,
    setIsNewProjectModalOpen,
    setIsOpeningProject
  ])
}
