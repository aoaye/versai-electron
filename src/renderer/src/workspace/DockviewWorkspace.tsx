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
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewPanel,
  type IDockviewPanelProps
} from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import './dockviewTheme.css'
import { VersaiDockviewTab } from './VersaiDockviewTab'
import { VersaiDockviewGroupActions } from './VersaiDockviewGroupActions'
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
import { enrichWorkspaceLayoutSnapshot } from './buildDocumentLayoutSnapshot'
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
  resolveWorkspaceTabContextMenuItems,
  type WorkspaceGroupLocation
} from './workspacePanelActions'
import { diagLog } from '../diagnostics/log'
import { resolveWorkspacePopoutUrl } from './resolveWorkspacePopoutUrl'
import { bindDocumentPanelDock } from './documentPanelDock'
import { isDocumentPanelId } from '../../../shared/documentSession'
import { DOCUMENT_PANEL_DEFINITIONS } from '../../../shared/documentPanels'
import { DocumentPanelHost } from './DocumentPanelHost'

export const WORKSPACE_LAYOUT_PERSIST_DEBOUNCE_MS = 400

export type DockviewWorkspacePanels = Record<WorkspacePanelId, React.ReactNode>

export type DockviewWorkspaceController = {
  focusOrReveal: (id: WorkspacePanelId) => void
  maximizeActive: () => void
  floatActive: () => void
  hideActive: () => void
  resetLayout: () => void
  applyLayoutSnapshot: (snapshot: WorkspaceLayoutSnapshot) => void
  captureLayoutSnapshot: () => WorkspaceLayoutSnapshot | null
  /** Layout to persist/save — pre-focus snapshot while Editor Focus is active. */
  captureWorkingLayoutSnapshot: () => WorkspaceLayoutSnapshot | null
  toggleOutputPreview: () => boolean
  isOutputPreviewVisible: () => boolean
  toggleEditorFocus: () => boolean
  isEditorFocusActive: () => boolean
  isPresent: (id: WorkspacePanelId) => boolean
  getPresentIds: () => WorkspacePanelId[]
  getActivePanelId: () => WorkspacePanelId | null
}

export interface DockviewWorkspaceProps {
  panels: DockviewWorkspacePanels
  liveTranscriptVisible?: boolean
  /** Drives the spaced light/dark Dockview theme (VRS-327). */
  isDark?: boolean
  /** Initial / restored layout from settings (VRS-193). */
  layoutSnapshot?: WorkspaceLayoutSnapshot | null
  onLayoutSnapshotChange?: (snapshot: WorkspaceLayoutSnapshot) => void
  onControllerReady?: (controller: DockviewWorkspaceController | null) => void
  onPresenceChange?: (presentIds: WorkspacePanelId[]) => void
  /**
   * Active panel and where its group currently lives. The location is needed
   * because maximize is only possible for groups docked in the grid (VRS-327).
   */
  onActivePanelChange?: (
    panelId: WorkspacePanelId | null,
    location: WorkspaceGroupLocation | null
  ) => void
  /** Fires when Editor Focus ends outside `toggleEditorFocus` (VRS-327). */
  onEditorFocusChange?: (active: boolean) => void
  /** When false, document panel close/hide is blocked (VRS-198). */
  onBeforeDocumentPanelRemove?: (panelId: string) => Promise<boolean>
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
  isDark = true,
  layoutSnapshot = null,
  onLayoutSnapshotChange,
  onControllerReady,
  onPresenceChange,
  onActivePanelChange,
  onEditorFocusChange,
  onBeforeDocumentPanelRemove
}: DockviewWorkspaceProps): React.JSX.Element {
  // Applied live via Dockview `updateOptions`; does not remount the dock.
  const theme = useMemo(() => createVersaiDockviewTheme(isDark), [isDark])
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
  const editorFocusReturnRef = useRef<WorkspaceLayoutSnapshot | null>(null)
  const editorFocusActiveRef = useRef(false)

  const publishPresence = useCallback(
    (api: DockviewApi) => {
      onPresenceChange?.(collectPresentIds(api))
    },
    [onPresenceChange]
  )

  const lastActiveReportRef = useRef<{
    id: WorkspacePanelId | null
    location: WorkspaceGroupLocation | null
  }>({ id: null, location: null })

  /** Deduped, so wiring this to layout changes does not churn consumers. */
  const reportActivePanel = useCallback(
    (api: DockviewApi) => {
      const panel = api.activePanel
      const id = panel && isWorkspacePanelId(panel.id) ? (panel.id as WorkspacePanelId) : null
      const location = panel ? (panel.api.location.type as WorkspaceGroupLocation) : null
      const previous = lastActiveReportRef.current
      if (previous.id === id && previous.location === location) return
      lastActiveReportRef.current = { id, location }
      onActivePanelChange?.(id, location)
    },
    [onActivePanelChange]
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
      const normalized = normalizeWorkspaceLayoutSnapshot(raw) ?? raw
      const snapshot = enrichWorkspaceLayoutSnapshot(normalized)
      lastEmittedSnapshotRef.current = snapshot
      onLayoutSnapshotChangeRef.current?.(snapshot)
    },
    []
  )

  const schedulePersist = useCallback(
    (api: DockviewApi) => {
      if (suppressPersistRef.current) return
      if (editorFocusActiveRef.current) return
      const gen = persistGenRef.current
      clearPersistTimer()
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null
        if (gen !== persistGenRef.current) return
        if (suppressPersistRef.current) return
        if (editorFocusActiveRef.current) return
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

  const hidePanel = useCallback(
    async (panel: IDockviewPanel) => {
      if (isDocumentPanelId(panel.id)) {
        const allowed = (await onBeforeDocumentPanelRemove?.(panel.id)) ?? true
        if (!allowed) return
        panel.api.close()
        return
      }
      if (!canHideWorkspacePanel(panel.id) || !isWorkspacePanelId(panel.id)) return
      panel.api.close()
    },
    [onBeforeDocumentPanelRemove]
  )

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
    editorFocusActiveRef.current = false
    editorFocusReturnRef.current = null
    applySnapshot(api, createDefaultWorkspaceLayoutSnapshot({ __versaiPendingDefault: true }))
  }, [applySnapshot])

  const clearEditorFocusState = useCallback(() => {
    editorFocusActiveRef.current = false
    editorFocusReturnRef.current = null
  }, [])

  const applyLayoutSnapshot = useCallback(
    (snapshot: WorkspaceLayoutSnapshot) => {
      const api = apiRef.current
      if (!api) return
      clearEditorFocusState()
      applySnapshot(api, snapshot)
    },
    [applySnapshot, clearEditorFocusState]
  )

  const captureLayoutSnapshot = useCallback((): WorkspaceLayoutSnapshot | null => {
    const api = apiRef.current
    if (!api) return null
    return {
      schemaVersion: 1,
      presetOrigin: 'custom',
      updatedAt: Date.now(),
      dockview: captureWorkspaceLayoutDockview(api)
    }
  }, [])

  const captureWorkingLayoutSnapshot = useCallback((): WorkspaceLayoutSnapshot | null => {
    if (editorFocusActiveRef.current && editorFocusReturnRef.current) {
      return editorFocusReturnRef.current
    }
    return captureLayoutSnapshot()
  }, [captureLayoutSnapshot])

  const isOutputPreviewVisible = useCallback(() => {
    return Boolean(apiRef.current?.getPanel('output-preview'))
  }, [])

  const toggleOutputPreview = useCallback(() => {
    const api = apiRef.current
    if (!api) return false
    clearEditorFocusState()
    const panel = api.getPanel('output-preview')
    if (panel) {
      panel.api.close()
      publishPresence(api)
      schedulePersist(api)
      return false
    }
    focusOrRevealWorkspacePanel(api, 'output-preview')
    publishPresence(api)
    schedulePersist(api)
    return true
  }, [clearEditorFocusState, publishPresence, schedulePersist])

  const isEditorFocusActive = useCallback(() => editorFocusActiveRef.current, [])

  const toggleEditorFocus = useCallback(() => {
    const api = apiRef.current
    if (!api) return false

    if (editorFocusActiveRef.current) {
      const saved = editorFocusReturnRef.current
      editorFocusActiveRef.current = false
      editorFocusReturnRef.current = null
      if (saved) {
        applySnapshot(api, saved)
        captureAndEmit(api, 'custom')
      } else {
        const editor = api.getPanel('editor-viewer')
        if (editor?.api.isMaximized()) editor.api.exitMaximized()
      }
      return false
    }

    const captured = captureLayoutSnapshot()
    if (captured) {
      editorFocusReturnRef.current = captured
    }
    editorFocusActiveRef.current = true
    clearPersistTimer()
    persistGenRef.current += 1
    const editor = api.getPanel('editor-viewer')
    if (editor && !editor.api.isMaximized()) {
      editor.api.maximize()
    } else if (!editor) {
      focusOrRevealWorkspacePanel(api, 'editor-viewer').api.maximize()
    }
    return true
  }, [applySnapshot, captureAndEmit, captureLayoutSnapshot, clearPersistTimer])

  useEffect(() => {
    bindDocumentPanelDock(apiRef.current)
    return () => bindDocumentPanelDock(null)
  }, [apiEpoch])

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
      applyLayoutSnapshot,
      captureLayoutSnapshot,
      captureWorkingLayoutSnapshot,
      toggleOutputPreview,
      isOutputPreviewVisible,
      toggleEditorFocus,
      isEditorFocusActive,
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
    applyLayoutSnapshot,
    captureLayoutSnapshot,
    captureWorkingLayoutSnapshot,
    toggleOutputPreview,
    isOutputPreviewVisible,
    toggleEditorFocus,
    isEditorFocusActive,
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
        // Also re-reports the active panel: floating or popping out its group
        // changes the location without changing which panel is active.
        reportActivePanel(api)
        schedulePersist(api)
      }),
      api.onDidActivePanelChange((ev) => {
        reportActivePanel(api)
        const panel = ev.panel
        const panelId =
          panel && isWorkspacePanelId(panel.id) ? (panel.id as WorkspacePanelId) : null
        if (!panelId) return
        requestAnimationFrame(() => {
          focusWorkspacePanelContent(panelId, hostRef.current)
        })
      }),
      // Editor Focus is nothing but "editor-viewer is maximized", and it
      // suppresses layout persistence while active. Un-maximizing by any other
      // route (group header control, tab context menu) must therefore end it,
      // or persistence stays off and the next toggle discards the operator's
      // rearrangement (VRS-327).
      api.onDidMaximizedGroupChange(() => {
        if (!editorFocusActiveRef.current) return
        if (api.getPanel('editor-viewer')?.api.isMaximized()) return
        clearEditorFocusState()
        onEditorFocusChange?.(false)
        schedulePersist(api)
      })
    ]
    return () => {
      for (const d of disposables) d.dispose()
    }
  }, [
    apiEpoch,
    publishPresence,
    reportActivePanel,
    schedulePersist,
    clearEditorFocusState,
    onEditorFocusChange
  ])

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
      if (api && !suppressPersistRef.current && !editorFocusActiveRef.current) {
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
    for (const def of DOCUMENT_PANEL_DEFINITIONS) {
      const componentKey = def.componentKey
      map[componentKey] = function DocumentPanelContent(props: IDockviewPanelProps) {
        return (
          <div
            className="@container flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-background outline-none"
            data-workspace-panel={props.api.id}
            tabIndex={-1}
          >
            <DocumentPanelHost panelId={props.api.id} />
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
    (props: Parameters<typeof VersaiDockviewTab>[0]) => (
      <VersaiDockviewTab
        {...props}
        onHidePanel={(panelId) => {
          const panel = apiRef.current?.getPanel(panelId)
          if (panel) hidePanel(panel)
        }}
      />
    ),
    [hidePanel]
  )

  const getTabContextMenuItems = useCallback(
    (params: { panel: IDockviewPanel }) =>
      resolveWorkspaceTabContextMenuItems(params.panel, hidePanel),
    [hidePanel]
  )

  return (
    <WorkspacePanelsContext.Provider value={panels}>
      {/* Rounding and elevation belong to each group (spaced theme), not an outer frame. */}
      <div
        ref={hostRef}
        className="h-full w-full min-h-0 min-w-0 flex-1 overflow-hidden"
        data-testid="dockview-workspace"
      >
        <DockviewReact
          className="h-full w-full"
          theme={theme}
          popoutUrl={popoutUrl}
          components={components}
          defaultTabComponent={defaultTabComponent}
          rightHeaderActionsComponent={VersaiDockviewGroupActions}
          onReady={onReady}
          getTabContextMenuItems={getTabContextMenuItems}
          floatingGroupBounds="boundedWithinViewport"
          keyboardNavigation
        />
      </div>
    </WorkspacePanelsContext.Provider>
  )
}
