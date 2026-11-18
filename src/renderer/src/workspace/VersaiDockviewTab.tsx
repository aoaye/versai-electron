import React, { useEffect, useState } from 'react'
import { DockviewDefaultTab, type IDockviewPanelHeaderProps } from 'dockview-react'
import { CaretDown, CaretUp, X } from '@phosphor-icons/react'
import { getWorkspacePanelDefinition, isWorkspacePanelId } from '../../../shared/workspacePanels'
import { isDocumentPanelId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import {
  canCollapseWorkspacePanel,
  canHideWorkspacePanel,
  isWorkspacePanelCollapsed,
  isWorkspacePanelCollapsibleNow
} from './workspacePanelActions'

export interface VersaiDockviewTabProps extends IDockviewPanelHeaderProps {
  onHidePanel?: (panelId: string) => void
  onToggleCollapsePanel?: (panelId: string) => boolean | void
}

/**
 * VersAI Dockview tab chrome (VRS-196): registry title, collapsible stack toggle,
 * accessible close/hide, and active indicator.
 */
export function VersaiDockviewTab({
  onHidePanel,
  onToggleCollapsePanel,
  ...props
}: VersaiDockviewTabProps): React.JSX.Element {
  const panelId = props.api.id
  const documentSession = useDocumentWorkspaceStore((s) => {
    if (!isDocumentPanelId(panelId)) return null
    const sessionId = panelId.slice(4)
    return s.sessions[sessionId] ?? null
  })
  const registryTitle = isWorkspacePanelId(panelId)
    ? getWorkspacePanelDefinition(panelId).title
    : (documentSession?.title ?? props.api.title)
  const isDocumentPanel = isDocumentPanelId(panelId)
  const hideClose = isDocumentPanel ? false : !canHideWorkspacePanel(panelId)
  const policyCollapsible = canCollapseWorkspacePanel(panelId) && Boolean(onToggleCollapsePanel)
  const isActive = props.api.isActive

  const [, setSyncTick] = useState(0)
  const [clickedState, setClickedState] = useState<{ panelId: string; collapsed: boolean } | null>(
    null
  )

  useEffect(() => {
    if (!policyCollapsible) return
    const bump = (): void => {
      setClickedState(null)
      setSyncTick((n) => n + 1)
    }
    const disposables = [
      props.api.onDidDimensionsChange?.(bump),
      props.api.onDidGroupChange?.(bump),
      props.api.onDidActiveChange?.(bump),
      props.api.onDidParametersChange?.(bump),
      props.containerApi?.onDidLayoutChange?.(bump)
    ]
    return () => {
      for (const d of disposables) d?.dispose?.()
    }
  }, [policyCollapsible, panelId, props.api, props.containerApi])

  const canCollapse =
    policyCollapsible && isWorkspacePanelCollapsibleNow({ id: panelId, api: props.api })
  const isCollapsed = canCollapse
    ? clickedState && clickedState.panelId === panelId
      ? clickedState.collapsed
      : isWorkspacePanelCollapsed({ id: panelId, api: props.api })
    : false

  return (
    <div
      className={`versai-dockview-tab flex h-full min-w-0 items-stretch ${
        isActive ? 'versai-dockview-tab--active' : ''
      }`}
      data-panel-id={panelId}
      data-active={isActive ? 'true' : 'false'}
      data-collapsed={isCollapsed ? 'true' : 'false'}
    >
      <DockviewDefaultTab
        {...props}
        hideClose
        title={registryTitle}
        closeActionOverride={undefined}
      />
      {canCollapse && onToggleCollapsePanel ? (
        <button
          type="button"
          className="versai-dockview-tab__collapse shrink-0"
          data-testid={`dockview-tab-collapse-${panelId}`}
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? `Expand ${registryTitle}` : `Collapse ${registryTitle}`}
          title={isCollapsed ? `Expand ${registryTitle}` : `Collapse ${registryTitle}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            const next = onToggleCollapsePanel(panelId)
            if (typeof next === 'boolean') {
              setClickedState({ panelId, collapsed: next })
            } else {
              setSyncTick((n) => n + 1)
            }
          }}
        >
          {isCollapsed ? (
            <CaretDown size={11} weight="bold" aria-hidden />
          ) : (
            <CaretUp size={11} weight="bold" aria-hidden />
          )}
        </button>
      ) : null}
      {!hideClose && onHidePanel ? (
        <button
          type="button"
          className="versai-dockview-tab__hide shrink-0"
          title={isDocumentPanel ? `Close ${registryTitle}` : `Hide ${registryTitle}`}
          aria-label={isDocumentPanel ? `Close ${registryTitle}` : `Hide ${registryTitle}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onHidePanel(panelId)
          }}
        >
          <X size={12} weight="bold" aria-hidden />
        </button>
      ) : null}
    </div>
  )
}
