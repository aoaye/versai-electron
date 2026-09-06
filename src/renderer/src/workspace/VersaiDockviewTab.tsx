import React from 'react'
import { DockviewDefaultTab, type IDockviewPanelHeaderProps } from 'dockview-react'
import { X } from '@phosphor-icons/react'
import { getWorkspacePanelDefinition, isWorkspacePanelId } from '../../../shared/workspacePanels'
import { isDocumentPanelId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { canHideWorkspacePanel } from './workspacePanelActions'

export interface VersaiDockviewTabProps extends IDockviewPanelHeaderProps {
  onHidePanel?: (panelId: string) => void
}

/**
 * VersAI Dockview tab chrome (VRS-196): registry title, accessible close/hide, active underline.
 */
export function VersaiDockviewTab({
  onHidePanel,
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
  const isActive = props.api.isActive

  return (
    <div
      className={`versai-dockview-tab flex h-full min-w-0 items-stretch ${
        isActive ? 'versai-dockview-tab--active' : ''
      }`}
      data-panel-id={panelId}
      data-active={isActive ? 'true' : 'false'}
    >
      <DockviewDefaultTab
        {...props}
        hideClose
        title={registryTitle}
        closeActionOverride={undefined}
      />
      {!hideClose && onHidePanel ? (
        <button
          type="button"
          className="versai-dockview-icon-button versai-dockview-tab__hide"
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
