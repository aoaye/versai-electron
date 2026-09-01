import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  DockviewDefaultTab,
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewPanel,
  type IDockviewPanelHeaderProps,
  type IDockviewPanelProps
} from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import './dockviewTheme.css'
import {
  WORKSPACE_PANEL_DEFINITIONS,
  isWorkspacePanelId,
  type WorkspacePanelId
} from '../../../shared/workspacePanels'
import {
  createDefaultWorkspaceLayoutSnapshot,
  normalizeWorkspaceLayoutSnapshot,
  workspaceLayoutSnapshotsEqual,
  type WorkspaceLayoutSnapshot
} from '../../../shared/workspaceLayoutSnapshot'
import { createVersaiDockviewTheme } from './versaiDockviewTheme'
import {
  applyWorkspaceLayoutSnapshot,
  captureWorkspaceLayoutDockview
} from './applyWorkspaceLayout'
import {
  applyLiveTranscriptVisibility,
  canHideWorkspacePanel,
  floatWorkspacePanel,
  focusOrRevealWorkspacePanel,
  focusWorkspacePanelContent,
  maximizeWorkspacePanel,
  resolveWorkspaceTabContextMenuItems
} from './workspacePanelActions'
import { diagLog } from '../diagnostics/log'
import { resolveWorkspacePopoutUrl } from './resolveWorkspacePopoutUrl'

export const WORKSPACE_LAYOUT_PERSIST_DEBOUNCE_MS = 400

export type DockviewWorkspacePanels = Record<WorkspacePanelId, React.ReactNode>

export type DockviewWorkspaceController = {
  focusOrReveal: (id: WorkspacePanelId) => void
  maximizeActive: () => void
  floatActive: () => void
  hideActive: () => void
  resetLayout: () => void
  isPresent: (id: WorkspacePanelId) => boolean
  getPresentIds: () => WorkspacePanelId[]
  getActivePanelId: () => WorkspacePanelId | null
}

export interface DockviewWorkspaceProps {
  panels: DockviewWorkspacePanels
  liveTranscriptVisible?: boolean
  /** Initial / restored layout from settings (VRS-193). */
  layoutSnapshot?: WorkspaceLayoutSnapshot | null
  onLayoutSnapshotChange?: (snapshot: WorkspaceLayoutSnapshot) => void
  onControllerReady?: (controller: DockviewWorkspaceController | null) => void
  onPresenceChange?: (presentIds: WorkspacePanelId[]) => void
  onActivePanelChange?: (panelId: WorkspacePanelId | null) => void
}

const WorkspacePanelsContext = createContext<DockviewWorkspacePanels | null>(null)

function collectPresentIds(api: DockviewApi): WorkspacePanelId[] {
  const out: WorkspacePanelId[] = []
  for (const panel of api.panels) {
    if (isWorkspacePanelId(panel.id)) out.push(panel.id)
  }
  return out
}

/**
 * Dockview workspace shell (VRS-191 / VRS-192 / VRS-193).
 * Persists layout via WorkspaceLayoutSnapshot; PanelErrorBoundary stays in App.
 */
export function DockviewWorkspace({
  panels,
  liveTranscriptVisible = true,
  layoutSnapshot = null,
  onLayoutSnapshotChange,
  onControllerReady,
  onPresenceChange,
  onActivePanelChange
}: DockviewWorkspaceProps): React.JSX.Element {
  const theme = useMemo(() => createVersaiDockviewTheme(), [])
  const liveVisibleRef = useRef(liveTranscriptVisible)
  useEffect(() => {
    liveVisibleRef.current = liveTranscriptVisible
  }, [liveTranscriptVisible])

  const layoutSnapshotRef = useRef(layoutSnapshot)
  useEffect(() => {
    layoutSnapshotRef.current = layoutSnapshot
  }, [layoutSnapshot])

  const onLayoutSnapshotChangeRef = useRef(onLayoutSnapshotChange)
  useEffect(() => {
    onLayoutSnapshotChangeRef.current = onLayoutSnapshotChange
  }, [onLayoutSnapshotChange])

  const apiRef = useRef<DockviewApi | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [apiEpoch, setApiEpoch] = useState(0)
  const [popoutUrl, setPopoutUrl] = useState<string | undefined>(undefined)
  const persistGenRef = useRef(0)
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressPersistRef = useRef(false)
  const lastEmittedSnapshotRef = useRef<WorkspaceLayoutSnapshot | null>(null)

  const publishPresence = useCallback(
    (api: DockviewApi) => {
      onPresenceChange?.(collectPresentIds(api))
    },
    [onPresenceChange]
  )

  const clearPersistTimer = useCallback(() => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current)
      persistTimerRef.current = null
    }
  }, [])

  const captureAndEmit = useCallback(
    (api: DockviewApi, presetOrigin: WorkspaceLayoutSnapshot['presetOrigin'] = 'custom') => {
      const dockview = captureWorkspaceLayoutDockview(api)
      const raw: WorkspaceLayoutSnapshot = {
        schemaVersion: 1,
        presetOrigin,
        updatedAt: Date.now(),
        dockview
      }
      const snapshot = normalizeWorkspaceLayoutSnapshot(raw) ?? raw
      lastEmittedSnapshotRef.current = snapshot
      onLayoutSnapshotChangeRef.current?.(snapshot)
    },
    []
  )

  const schedulePersist = useCallback(
    (api: DockviewApi) => {
      if (suppressPersistRef.current) return
      const gen = persistGenRef.current
      clearPersistTimer()
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null
        if (gen !== persistGenRef.current) return
        if (suppressPersistRef.current) return
        captureAndEmit(api, 'custom')
      }, WORKSPACE_LAYOUT_PERSIST_DEBOUNCE_MS)
    },
    [captureAndEmit, clearPersistTimer]
  )

  const applySnapshot = useCallback(
    (api: DockviewApi, snapshot: WorkspaceLayoutSnapshot | null) => {
      suppressPersistRef.current = true
      persistGenRef.current += 1
      clearPersistTimer()
      const result = applyWorkspaceLayoutSnapshot(api, snapshot, {
        liveTranscriptVisible: liveVisibleRef.current
      })
      if (result.usedFallback) {
        diagLog.warn('settings', 'Workspace layout restore fell back to default', {
          reason: result.reason
        })
        captureAndEmit(api, 'default')
      } else if (snapshot?.presetOrigin === 'migrated-legacy') {
        // Persist real Dockview JSON after one-shot legacy apply.
        captureAndEmit(api, 'migrated-legacy')
      } else if (
        snapshot?.dockview &&
        typeof snapshot.dockview === 'object' &&
        '__versaiPendingDefault' in snapshot.dockview
      ) {
        captureAndEmit(api, 'default')
      } else if (snapshot) {
        // Successful fromJSON restore — mark applied so the prop effect does not re-apply.
        lastEmittedSnapshotRef.current = normalizeWorkspaceLayoutSnapshot(snapshot) ?? snapshot
      }
      publishPresence(api)
      requestAnimationFrame(() => {
        suppressPersistRef.current = false
      })
    },
    [captureAndEmit, clearPersistTimer, publishPresence]
  )

  const hidePanel = useCallback((panel: IDockviewPanel) => {
    if (!canHideWorkspacePanel(panel.id) || !isWorkspacePanelId(panel.id)) return
    panel.api.close()
  }, [])

  const focusOrReveal = useCallback(
    (id: WorkspacePanelId) => {
      const api = apiRef.current
      if (!api) return
      focusOrRevealWorkspacePanel(api, id)
      publishPresence(api)
      requestAnimationFrame(() => {
        focusWorkspacePanelContent(id, hostRef.current)
      })
    },
    [publishPresence]
  )

  const maximizeActive = useCallback(() => {
    const panel = apiRef.current?.activePanel
    if (panel) maximizeWorkspacePanel(panel)
  }, [])

  const floatActive = useCallback(() => {
    const api = apiRef.current
    const panel = api?.activePanel
    if (api && panel) floatWorkspacePanel(api, panel)
  }, [])

  const hideActive = useCallback(() => {
    const panel = apiRef.current?.activePanel
    if (panel) hidePanel(panel)
  }, [hidePanel])

  const resetLayout = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    applySnapshot(api, createDefaultWorkspaceLayoutSnapshot({ __versaiPendingDefault: true }))
  }, [applySnapshot])

  useEffect(() => {
    if (!onControllerReady) return
    const api = apiRef.current
    if (!api) {
      onControllerReady(null)
      return
    }
    onControllerReady({
      focusOrReveal,
      maximizeActive,
      floatActive,
      hideActive,
      resetLayout,
      isPresent: (id) => Boolean(api.getPanel(id)),
      getPresentIds: () => collectPresentIds(api),
      getActivePanelId: () => {
        const id = api.activePanel?.id
        return id && isWorkspacePanelId(id) ? id : null
      }
    })
    return () => onControllerReady(null)
  }, [
    apiEpoch,
    focusOrReveal,
    maximizeActive,
    floatActive,
    hideActive,
    resetLayout,
    onControllerReady
  ])

  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    const disposables = [
      api.onDidRemovePanel(() => {
        publishPresence(api)
        schedulePersist(api)
      }),
      api.onDidAddPanel(() => {
        publishPresence(api)
        schedulePersist(api)
      }),
      api.onDidLayoutChange(() => {
        schedulePersist(api)
      }),
      api.onDidActivePanelChange((ev) => {
        const panel = ev.panel
        const panelId =
          panel && isWorkspacePanelId(panel.id) ? (panel.id as WorkspacePanelId) : null
        onActivePanelChange?.(panelId)
        if (!panelId) return
        requestAnimationFrame(() => {
          focusWorkspacePanelContent(panelId, hostRef.current)
        })
      })
    ]
    return () => {
      for (const d of disposables) d.dispose()
    }
  }, [apiEpoch, publishPresence, onActivePanelChange, schedulePersist])

  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    applyLiveTranscriptVisibility(api, liveTranscriptVisible)
  }, [apiEpoch, liveTranscriptVisible])

  // Re-apply when settings/crash recovery pushes a snapshot we did not just emit (VRS-193).
  useEffect(() => {
    const api = apiRef.current
    if (!api || apiEpoch === 0) return
    if (!layoutSnapshot) return
    if (suppressPersistRef.current) return
    if (workspaceLayoutSnapshotsEqual(layoutSnapshot, lastEmittedSnapshotRef.current)) return
    applySnapshot(api, layoutSnapshot)
  }, [layoutSnapshot, apiEpoch, applySnapshot])

  useEffect(() => {
    let cancelled = false
    resolveWorkspacePopoutUrl()
      .then((url) => {
        if (!cancelled) setPopoutUrl(url)
      })
      .catch(() => {
        if (!cancelled) setPopoutUrl(`${window.location.origin}/popout.html`)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    return () => {
      clearPersistTimer()
      const api = apiRef.current
      if (api && !suppressPersistRef.current) {
        captureAndEmit(api, 'custom')
      }
    }
  }, [captureAndEmit, clearPersistTimer])

  const components = useMemo(() => {
    const map: Record<string, React.FunctionComponent<IDockviewPanelProps>> = {}
    for (const def of WORKSPACE_PANEL_DEFINITIONS) {
      const panelId = def.id
      const componentKey = def.componentKey
      map[componentKey] = function WorkspacePanelContent() {
        const allPanels = useContext(WorkspacePanelsContext)
        const node = allPanels?.[panelId] ?? null
        return (
          <div
            className="@container flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-background outline-none"
            data-workspace-panel={panelId}
            data-testid={`workspace-panel-${panelId}`}
            tabIndex={-1}
          >
            {node}
          </div>
        )
      }
    }
    return map
  }, [])

  const onReady = useCallback(
    (event: DockviewReadyEvent) => {
      const api = event.api
      apiRef.current = api
      applySnapshot(api, layoutSnapshotRef.current)
      setApiEpoch((n) => n + 1)
    },
    [applySnapshot]
  )

  const defaultTabComponent = useCallback(
    (props: IDockviewPanelHeaderProps) => {
      const panelId = props.api.id
      const hideClose = !canHideWorkspacePanel(panelId)
      return (
        <DockviewDefaultTab
          {...props}
          hideClose={hideClose}
          closeActionOverride={
            hideClose
              ? undefined
              : () => {
                  const panel = apiRef.current?.getPanel(panelId)
                  if (panel) hidePanel(panel)
                }
          }
        />
      )
    },
    [hidePanel]
  )

  const getTabContextMenuItems = useCallback(
    (params: { panel: IDockviewPanel }) =>
      resolveWorkspaceTabContextMenuItems(params.panel, hidePanel),
    [hidePanel]
  )

  return (
    <WorkspacePanelsContext.Provider value={panels}>
      <div
        ref={hostRef}
        className="h-full w-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-border-subtle"
        data-testid="dockview-workspace"
      >
        <DockviewReact
          className="h-full w-full"
          theme={theme}
          popoutUrl={popoutUrl}
          components={components}
          defaultTabComponent={defaultTabComponent}
          onReady={onReady}
          getTabContextMenuItems={getTabContextMenuItems}
          floatingGroupBounds="boundedWithinViewport"
          keyboardNavigation
          singleTabMode="fullwidth"
        />
      </div>
    </WorkspacePanelsContext.Provider>
  )
}
