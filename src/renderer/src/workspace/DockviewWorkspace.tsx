import { MediaHeaderHost, RegisterMediaHeader } from './MediaHeader'
import { useDiagnosticsMode } from '../hooks/useDiagnosticsMode'
import { EditorActionsContext } from './EditorActionsContext'
import { Button, Dropdown } from '../components/ui'
import { Plus, CornersOut, CornersIn } from '@phosphor-icons/react'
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
  type IDockviewHeaderActionsProps,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewPanel,
  type IDockviewPanelProps
} from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import './dockviewTheme.css'
import { VersaiDockviewTab } from './VersaiDockviewTab'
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
  applySlimTranscriptHeight,
  canHideWorkspacePanel,
  floatWorkspacePanel,
  focusOrRevealWorkspacePanel,
  focusWorkspacePanelContent,
  isWorkspacePanelCollapsed,
  maximizeWorkspacePanel,
  reconcileCollapsedWorkspacePanels,
  resolveWorkspaceTabContextMenuItems,
  toggleWorkspacePanelCollapsed
} from './workspacePanelActions'
import { diagLog } from '../diagnostics/log'
import { resolveWorkspacePopoutUrl } from './resolveWorkspacePopoutUrl'
import { bindDocumentPanelDock } from './documentPanelDock'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { isDocumentPanelId, parseDocumentPanelId } from '../../../shared/documentSession'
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
  toggleTranscript: () => void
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
  locked?: boolean
  liveTranscriptVisible?: boolean
  /** Initial / restored layout from settings (VRS-193). */
  layoutSnapshot?: WorkspaceLayoutSnapshot | null
  onLayoutSnapshotChange?: (snapshot: WorkspaceLayoutSnapshot) => void
  onControllerReady?: (controller: DockviewWorkspaceController | null) => void
  onPresenceChange?: (presentIds: WorkspacePanelId[]) => void
  onActivePanelChange?: (panelId: WorkspacePanelId | null) => void
  /** When false, document panel close/hide is blocked (VRS-198). */
  onBeforeDocumentPanelRemove?: (panelId: string) => Promise<boolean>
}

function WorkspaceActions({ activePanel }: IDockviewHeaderActionsProps): React.JSX.Element | null {
  const registerMedia = useContext(RegisterMediaHeader)
  const actions = useContext(EditorActionsContext)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node || !activePanel) return
    let restore: (() => void) | undefined
    const resize = (e: Event): void => {
      if ((e as CustomEvent<boolean>).detail) {
        restore ??= applySlimTranscriptHeight(activePanel)
      } else {
        restore?.()
        restore = undefined
      }
    }
    node.addEventListener('transcript-height', resize)
    return () => {
      node.removeEventListener('transcript-height', resize)
      restore?.()
    }
  }, [activePanel])
  if (
    actions &&
    activePanel &&
    (activePanel.id === 'editor-viewer' || isDocumentPanelId(activePanel.id))
  )
    return (
      <div className="flex items-center">
        <Dropdown
          align="right"
          trigger={
            <Button size="xs" variant="ghost" aria-label="Create song or slide deck">
              <Plus />
            </Button>
          }
          items={[
            { id: 'song', label: 'New Song', onClick: actions.song },
            { id: 'deck', label: 'New Slide Deck', onClick: actions.deck }
          ]}
        />
        <Button
          size="xs"
          variant="ghost"
          aria-label={actions.focused ? 'Restore editor layout' : 'Expand editor'}
          onClick={actions.focus}
        >
          {actions.focused ? <CornersIn /> : <CornersOut />}
        </Button>
      </div>
    )
  if (activePanel?.id === 'media-browser')
    return (
      <div
        key="media"
        ref={registerMedia}
        data-testid="media-actions"
        data-kbd-scope="media-grid"
        className="flex items-center shrink-0"
      />
    )
  if (activePanel?.id !== 'live-transcript') return null
  return <div ref={ref} id="transcript-actions" className="flex items-center" />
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
  locked = false,
  liveTranscriptVisible = true,
  layoutSnapshot = null,
  onLayoutSnapshotChange,
  onControllerReady,
  onPresenceChange,
  onActivePanelChange,
  onBeforeDocumentPanelRemove
}: DockviewWorkspaceProps): React.JSX.Element {
  const [mediaHost, setMediaHost] = useState<HTMLDivElement | null>(null)
  const [colorScheme, setColorScheme] = useState<'dark' | 'light'>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('light')
      ? 'light'
      : 'dark'
  )

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const root = document.documentElement
    const observer = new MutationObserver(() => {
      setColorScheme(root.classList.contains('light') ? 'light' : 'dark')
    })
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  const theme = useMemo(() => createVersaiDockviewTheme({ colorScheme }), [colorScheme])
  const lockedRef = useRef(locked)
  useEffect(() => {
    lockedRef.current = locked
  }, [locked])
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

  const diagnostics = useDiagnosticsMode()
  useEffect(() => {
    if (!diagnostics) apiRef.current?.getPanel('diagnostics')?.api.close()
  }, [diagnostics, apiEpoch, layoutSnapshot])
  const applySnapshot = useCallback(
    (api: DockviewApi, snapshot: WorkspaceLayoutSnapshot | null) => {
      suppressPersistRef.current = true
      persistGenRef.current += 1
      clearPersistTimer()
      const result = applyWorkspaceLayoutSnapshot(api, snapshot, {
        liveTranscriptVisible: liveVisibleRef.current
      })
      if (!diagnostics) api.getPanel('diagnostics')?.api.close()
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
      reconcileCollapsedWorkspacePanels(api)
      publishPresence(api)
      requestAnimationFrame(() => {
        suppressPersistRef.current = false
      })
    },
    [diagnostics, captureAndEmit, clearPersistTimer, publishPresence]
  )

  const hidePanel = useCallback(
    async (panel: IDockviewPanel) => {
      if (lockedRef.current) return
      if (isDocumentPanelId(panel.id)) {
        const allowed = (await onBeforeDocumentPanelRemove?.(panel.id)) ?? true
        if (!allowed || lockedRef.current) return
        panel.api.close()
        return
      }
      if (!canHideWorkspacePanel(panel.id) || !isWorkspacePanelId(panel.id)) return
      panel.api.close()
    },
    [onBeforeDocumentPanelRemove]
  )

  // Dockview keeps the underlying layout mounted. Unmaximize in place so
  // drafts, playback and scroll positions survive temporary editor focus.
  const exitEditorFocus = useCallback((api: DockviewApi) => {
    if (!editorFocusActiveRef.current) return
    editorFocusActiveRef.current = false
    editorFocusReturnRef.current = null
    api.exitMaximizedGroup()
  }, [])

  const focusOrReveal = useCallback(
    (id: WorkspacePanelId) => {
      const api = apiRef.current
      if (!api) return
      if (id !== 'editor-viewer') exitEditorFocus(api)
      focusOrRevealWorkspacePanel(api, id)
      publishPresence(api)
      requestAnimationFrame(() => {
        focusWorkspacePanelContent(id, hostRef.current)
      })
    },
    [exitEditorFocus, publishPresence]
  )

  const maximizeActive = useCallback(() => {
    const panel = apiRef.current?.activePanel
    if (panel) maximizeWorkspacePanel(panel)
  }, [])

  const floatActive = useCallback(() => {
    if (lockedRef.current) return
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
    const panel = apiRef.current?.getPanel('output-preview')
    return Boolean(
      !editorFocusActiveRef.current &&
      panel &&
      panel.api.isVisible &&
      !isWorkspacePanelCollapsed(panel)
    )
  }, [])

  const toggleTranscript = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    const panel = api.getPanel('live-transcript')
    if (
      !editorFocusActiveRef.current &&
      panel?.api.isVisible &&
      !isWorkspacePanelCollapsed(panel)
    ) {
      if (!toggleWorkspacePanelCollapsed(panel, api) && !lockedRef.current) panel.api.close()
    } else {
      focusOrReveal('live-transcript')
    }
    publishPresence(api)
    schedulePersist(api)
  }, [focusOrReveal, publishPresence, schedulePersist])
  const toggleOutputPreview = useCallback(() => {
    const api = apiRef.current
    if (!api) return false
    const visible = isOutputPreviewVisible()
    exitEditorFocus(api)
    const panel = api.getPanel('output-preview')
    if (panel && visible) {
      if (lockedRef.current) return true
      panel.api.close()
      publishPresence(api)
      schedulePersist(api)
      return false
    }
    api.exitMaximizedGroup()
    focusOrRevealWorkspacePanel(api, 'output-preview')
    publishPresence(api)
    schedulePersist(api)
    return true
  }, [exitEditorFocus, isOutputPreviewVisible, publishPresence, schedulePersist])

  const isEditorFocusActive = useCallback(() => editorFocusActiveRef.current, [])

  const toggleEditorFocus = useCallback(() => {
    const api = apiRef.current
    if (!api) return false

    if (editorFocusActiveRef.current) {
      exitEditorFocus(api)
      publishPresence(api)
      schedulePersist(api)
      return false
    }

    const captured = captureLayoutSnapshot()
    if (captured) {
      editorFocusReturnRef.current = captured
    }
    editorFocusActiveRef.current = true
    clearPersistTimer()
    persistGenRef.current += 1
    const editor =
      api.activePanel && isDocumentPanelId(api.activePanel.id)
        ? api.activePanel
        : focusOrRevealWorkspacePanel(api, 'editor-viewer')
    if (!editor.api.isMaximized()) editor.api.maximize()
    publishPresence(api)
    return true
  }, [captureLayoutSnapshot, clearPersistTimer, exitEditorFocus, publishPresence, schedulePersist])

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
      toggleTranscript,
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
    toggleTranscript,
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
      api.onDidMaximizedGroupChange(() => {
        if (!api.getPanel('editor-viewer')?.api.isMaximized()) clearEditorFocusState()
        publishPresence(api)
      }),
      api.onDidRemovePanel((panel) => {
        if (isDocumentPanelId(panel.id) && editorFocusActiveRef.current) exitEditorFocus(api)
        publishPresence(api)
        schedulePersist(api)
      }),
      api.onDidAddPanel(() => {
        publishPresence(api)
        schedulePersist(api)
      }),
      api.onDidLayoutChange(() => {
        reconcileCollapsedWorkspacePanels(api)
        schedulePersist(api)
      }),
      api.onDidActivePanelChange((ev) => {
        publishPresence(api)
        const panel = ev.panel
        const sessionId = panel && parseDocumentPanelId(panel.id)
        if (sessionId) {
          const store = useDocumentWorkspaceStore.getState()
          if (store.activeSessionId !== sessionId) store.focusSession(sessionId)
        }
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
  }, [
    apiEpoch,
    exitEditorFocus,
    clearEditorFocusState,
    publishPresence,
    onActivePanelChange,
    schedulePersist
  ])

  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    applyLiveTranscriptVisibility(api, liveTranscriptVisible, { collapseToDefault: false })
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
        onToggleCollapsePanel={(panelId) => {
          if (lockedRef.current) return false
          const panel = apiRef.current?.getPanel(panelId)
          if (!panel) return false
          const next = toggleWorkspacePanelCollapsed(panel, apiRef.current ?? undefined)
          if (apiRef.current) {
            publishPresence(apiRef.current)
            schedulePersist(apiRef.current)
          }
          return next
        }}
        onHidePanel={(panelId) => {
          const panel = apiRef.current?.getPanel(panelId)
          if (panel) hidePanel(panel)
        }}
      />
    ),
    [hidePanel, publishPresence, schedulePersist]
  )

  const getTabContextMenuItems = useCallback(
    (params: { panel: IDockviewPanel }) =>
      lockedRef.current ? [] : resolveWorkspaceTabContextMenuItems(params.panel, hidePanel),
    [hidePanel]
  )

  return (
    <RegisterMediaHeader.Provider value={setMediaHost}>
      <MediaHeaderHost.Provider value={mediaHost}>
        <WorkspacePanelsContext.Provider value={panels}>
          <div
            ref={hostRef}
            className="h-full w-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-border-subtle"
            data-testid="dockview-workspace"
            data-layout-locked={locked}
            onPointerDownCapture={(event) => {
              if (
                locked &&
                (event.target as Element).closest(
                  '.dv-floating-titlebar, .dv-floating-overlay-host .dv-tabs-and-actions-container'
                )
              ) {
                event.stopPropagation()
              }
            }}
            onDragStartCapture={(event) => {
              if (locked && (event.target as Element).closest('.dv-tabs-and-actions-container'))
                event.preventDefault()
            }}
          >
            <DockviewReact
              locked={locked}
              disableDnd={locked}
              className="h-full w-full"
              theme={theme}
              popoutUrl={popoutUrl}
              components={components}
              rightHeaderActionsComponent={WorkspaceActions}
              defaultTabComponent={defaultTabComponent}
              onReady={onReady}
              getTabContextMenuItems={getTabContextMenuItems}
              floatingGroupBounds="boundedWithinViewport"
              keyboardNavigation
              singleTabMode="fullwidth"
            />
          </div>
        </WorkspacePanelsContext.Provider>
      </MediaHeaderHost.Provider>
    </RegisterMediaHeader.Provider>
  )
}
