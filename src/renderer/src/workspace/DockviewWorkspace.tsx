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
import { buildDefaultDockviewLayout } from './buildDefaultDockviewLayout'
import { createVersaiDockviewTheme } from './versaiDockviewTheme'
import {
  applyLiveTranscriptVisibility,
  canHideWorkspacePanel,
  floatWorkspacePanel,
  focusOrRevealWorkspacePanel,
  focusWorkspacePanelContent,
  maximizeWorkspacePanel,
  resolveWorkspaceTabContextMenuItems
} from './workspacePanelActions'

export type DockviewWorkspacePanels = Record<WorkspacePanelId, React.ReactNode>

export type DockviewWorkspaceController = {
  focusOrReveal: (id: WorkspacePanelId) => void
  maximizeActive: () => void
  floatActive: () => void
  hideActive: () => void
  isPresent: (id: WorkspacePanelId) => boolean
  getPresentIds: () => WorkspacePanelId[]
  getActivePanelId: () => WorkspacePanelId | null
}

export interface DockviewWorkspaceProps {
  panels: DockviewWorkspacePanels
  /** Mirrors settings.liveTranscriptVisible (default true). */
  liveTranscriptVisible?: boolean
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
 * Dockview workspace shell (VRS-191 / VRS-192).
 * Controlled docking, tabbing, in-window float, maximize; no persistence (VRS-193).
 * PanelErrorBoundary ownership stays with each panel host (App).
 */
export function DockviewWorkspace({
  panels,
  liveTranscriptVisible = true,
  onControllerReady,
  onPresenceChange,
  onActivePanelChange
}: DockviewWorkspaceProps): React.JSX.Element {
  const theme = useMemo(() => createVersaiDockviewTheme(), [])
  const liveVisibleRef = useRef(liveTranscriptVisible)
  useEffect(() => {
    liveVisibleRef.current = liveTranscriptVisible
  }, [liveTranscriptVisible])

  const apiRef = useRef<DockviewApi | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [apiEpoch, setApiEpoch] = useState(0)

  const publishPresence = useCallback(
    (api: DockviewApi) => {
      onPresenceChange?.(collectPresentIds(api))
    },
    [onPresenceChange]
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
      isPresent: (id) => Boolean(api.getPanel(id)),
      getPresentIds: () => collectPresentIds(api),
      getActivePanelId: () => {
        const id = api.activePanel?.id
        return id && isWorkspacePanelId(id) ? id : null
      }
    })
    return () => onControllerReady(null)
  }, [apiEpoch, focusOrReveal, maximizeActive, floatActive, hideActive, onControllerReady])

  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    const disposables = [
      api.onDidRemovePanel(() => publishPresence(api)),
      api.onDidAddPanel(() => publishPresence(api)),
      api.onDidActivePanelChange((ev) => {
        const panel = ev.panel
        const panelId =
          panel && isWorkspacePanelId(panel.id) ? (panel.id as WorkspacePanelId) : null
        onActivePanelChange?.(panelId)
        if (!panelId) return
        // Only when focus is outside the panel — never steal from text entry.
        requestAnimationFrame(() => {
          focusWorkspacePanelContent(panelId, hostRef.current)
        })
      })
    ]
    return () => {
      for (const d of disposables) d.dispose()
    }
  }, [apiEpoch, publishPresence, onActivePanelChange])

  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    applyLiveTranscriptVisibility(api, liveTranscriptVisible)
  }, [apiEpoch, liveTranscriptVisible])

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
      buildDefaultDockviewLayout(api, {
        liveTranscriptVisible: liveVisibleRef.current
      })
      publishPresence(api)
      setApiEpoch((n) => n + 1)
    },
    [publishPresence]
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
