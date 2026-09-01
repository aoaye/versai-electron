import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react'
import {
  DockviewDefaultTab,
  DockviewReact,
  type DockviewReadyEvent,
  type IDockviewPanelHeaderProps,
  type IDockviewPanelProps
} from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import './dockviewTheme.css'
import { WORKSPACE_PANEL_DEFINITIONS, type WorkspacePanelId } from '../../../shared/workspacePanels'
import { buildDefaultDockviewLayout } from './buildDefaultDockviewLayout'
import { createVersaiDockviewTheme } from './versaiDockviewTheme'

export type DockviewWorkspacePanels = Record<WorkspacePanelId, React.ReactNode>

export interface DockviewWorkspaceProps {
  panels: DockviewWorkspacePanels
  /** Mirrors settings.liveTranscriptVisible (default true). */
  liveTranscriptVisible?: boolean
}

const WorkspacePanelsContext = createContext<DockviewWorkspacePanels | null>(null)

/**
 * Dockview workspace shell (VRS-191).
 * DnD / floating disabled until VRS-192; no layout persistence (VRS-193).
 * PanelErrorBoundary ownership stays with each panel host (App).
 */
export function DockviewWorkspace({
  panels,
  liveTranscriptVisible = true
}: DockviewWorkspaceProps): React.JSX.Element {
  const theme = useMemo(() => createVersaiDockviewTheme(), [])
  const liveVisibleRef = useRef(liveTranscriptVisible)
  useEffect(() => {
    liveVisibleRef.current = liveTranscriptVisible
  }, [liveTranscriptVisible])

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
            className="@container flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-background"
            data-workspace-panel={panelId}
            data-testid={`workspace-panel-${panelId}`}
          >
            {node}
          </div>
        )
      }
    }
    return map
  }, [])

  const onReady = useCallback((event: DockviewReadyEvent) => {
    buildDefaultDockviewLayout(event.api, {
      liveTranscriptVisible: liveVisibleRef.current
    })
  }, [])

  const defaultTabComponent = useCallback(
    (props: IDockviewPanelHeaderProps) => <DockviewDefaultTab {...props} hideClose />,
    []
  )

  return (
    <WorkspacePanelsContext.Provider value={panels}>
      <div
        className="h-full w-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-border-subtle"
        data-testid="dockview-workspace"
      >
        <DockviewReact
          className="h-full w-full"
          theme={theme}
          components={components}
          defaultTabComponent={defaultTabComponent}
          onReady={onReady}
          disableDnd
          disableFloatingGroups
          singleTabMode="fullwidth"
        />
      </div>
    </WorkspacePanelsContext.Provider>
  )
}
