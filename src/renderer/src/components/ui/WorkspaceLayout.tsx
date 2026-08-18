import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CaretRight, CaretLeft, CaretDown, CaretUp } from '@phosphor-icons/react'
import type { Layout, LayoutChangedMeta, PanelImperativeHandle } from 'react-resizable-panels'
import { persistPaneSize, restorePaneIfCollapsedAway, syncPersistedPane } from './paneLayout'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from './shadcn/resizable'
import { PANE_SIZE_MAX_PCT, PANE_SIZE_MIN_PCT } from '../../../../shared/panelStates'

/** Percentage floors so collapsible panes cannot auto-collapse when the group is still 0px. */
const PANE_MIN_SIZE = `${PANE_SIZE_MIN_PCT}%`
const PANE_MAX_SIZE = `${PANE_SIZE_MAX_PCT}%`
const PANE_BODY_CLASS = 'flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden'

export interface WorkspaceLayoutProps {
  left: React.ReactNode
  topCenter: React.ReactNode
  bottomCenter: React.ReactNode
  bottom: React.ReactNode
  leftCollapsed?: boolean
  onLeftCollapseChange?: (collapsed: boolean) => void
  topCenterCollapsed?: boolean
  onTopCenterCollapseChange?: (collapsed: boolean) => void
  bottomCollapsed?: boolean
  onBottomCollapseChange?: (collapsed: boolean) => void
  leftSizePct?: number
  onLeftPaneChange?: (patch: { collapsed?: boolean; sizePct?: number }) => void
  rightSizePct?: number
  onRightPaneChange?: (patch: { collapsed?: boolean; sizePct?: number }) => void
  bottomSizePct?: number
  onBottomPaneChange?: (patch: { collapsed?: boolean; sizePct?: number }) => void
}

export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({
  left,
  topCenter,
  bottomCenter,
  bottom,
  leftCollapsed,
  onLeftCollapseChange,
  topCenterCollapsed,
  onTopCenterCollapseChange,
  bottomCollapsed,
  onBottomCollapseChange,
  leftSizePct = 26,
  onLeftPaneChange,
  rightSizePct = 24,
  onRightPaneChange,
  bottomSizePct = 30,
  onBottomPaneChange
}) => {
  const [localLeftCollapsed, setLocalLeftCollapsed] = useState(false)
  const [localTopCenterCollapsed, setLocalTopCenterCollapsed] = useState(false)
  const [localBottomCollapsed, setLocalBottomCollapsed] = useState(false)
  const leftPanelRef = useRef<PanelImperativeHandle | null>(null)
  const rightPanelRef = useRef<PanelImperativeHandle | null>(null)
  const bottomPanelRef = useRef<PanelImperativeHandle | null>(null)

  const isLeftCollapsed = leftCollapsed !== undefined ? leftCollapsed : localLeftCollapsed
  const isTopCenterCollapsed =
    topCenterCollapsed !== undefined ? topCenterCollapsed : localTopCenterCollapsed
  const isBottomCollapsed = bottomCollapsed !== undefined ? bottomCollapsed : localBottomCollapsed

  const handleLeftCollapseToggle = (): void => {
    if (onLeftCollapseChange) {
      onLeftCollapseChange(!isLeftCollapsed)
    } else {
      setLocalLeftCollapsed(!localLeftCollapsed)
    }
  }

  const handleTopCenterCollapseToggle = (): void => {
    if (onTopCenterCollapseChange) {
      onTopCenterCollapseChange(!isTopCenterCollapsed)
    } else {
      setLocalTopCenterCollapsed(!localTopCenterCollapsed)
    }
  }

  const handleBottomCollapseToggle = (): void => {
    if (onBottomCollapseChange) {
      onBottomCollapseChange(!isBottomCollapsed)
    } else {
      setLocalBottomCollapsed(!localBottomCollapsed)
    }
  }

  useEffect(() => {
    syncPersistedPane(leftPanelRef.current, isLeftCollapsed, leftSizePct)
  }, [isLeftCollapsed, leftSizePct])

  useEffect(() => {
    syncPersistedPane(rightPanelRef.current, isTopCenterCollapsed, rightSizePct)
  }, [isTopCenterCollapsed, rightSizePct])

  useEffect(() => {
    syncPersistedPane(bottomPanelRef.current, isBottomCollapsed, bottomSizePct)
  }, [isBottomCollapsed, bottomSizePct])

  const handleOuterLayoutChanged = useCallback(
    (layout: Layout, meta: LayoutChangedMeta) => {
      if (meta.isUserInteraction) {
        persistPaneSize(layout['workspace-left'], onLeftPaneChange)
        return
      }
      restorePaneIfCollapsedAway(leftPanelRef.current, isLeftCollapsed, leftSizePct)
    },
    [onLeftPaneChange, isLeftCollapsed, leftSizePct]
  )

  const handlePreviewLayoutChanged = useCallback(
    (layout: Layout, meta: LayoutChangedMeta) => {
      if (meta.isUserInteraction) {
        persistPaneSize(layout['workspace-right'], onRightPaneChange)
        return
      }
      restorePaneIfCollapsedAway(rightPanelRef.current, isTopCenterCollapsed, rightSizePct)
    },
    [onRightPaneChange, isTopCenterCollapsed, rightSizePct]
  )

  const handleVerticalLayoutChanged = useCallback(
    (layout: Layout, meta: LayoutChangedMeta) => {
      if (meta.isUserInteraction) {
        persistPaneSize(layout['workspace-bottom'], onBottomPaneChange)
        return
      }
      restorePaneIfCollapsedAway(bottomPanelRef.current, isBottomCollapsed, bottomSizePct)
    },
    [onBottomPaneChange, isBottomCollapsed, bottomSizePct]
  )

  return (
    <div
      data-testid="workspace-layout"
      className="flex h-full min-h-0 w-full flex-1 overflow-hidden rounded-lg border border-border-subtle bg-background text-text-primary"
    >
      <ResizablePanelGroup
        id="workspace-shell"
        orientation="horizontal"
        defaultLayout={{
          'workspace-left': leftSizePct,
          'workspace-main': Math.max(100 - leftSizePct, 40)
        }}
        onLayoutChanged={handleOuterLayoutChanged}
      >
        <ResizablePanel
          id="workspace-left"
          panelRef={leftPanelRef}
          defaultSize={`${leftSizePct}%`}
          minSize={PANE_MIN_SIZE}
          maxSize={PANE_MAX_SIZE}
          collapsible
          collapsedSize={0}
          className="@container border-r border-border-subtle bg-background-elevated"
        >
          <div className={PANE_BODY_CLASS}>{!isLeftCollapsed && left}</div>
        </ResizablePanel>

        <ResizableHandle id="workspace-left-handle" withHandle className="group bg-border-subtle">
          <button
            type="button"
            onClick={handleLeftCollapseToggle}
            onPointerDown={(event) => event.stopPropagation()}
            className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border-subtle bg-background-elevated p-1 shadow-xs transition-colors hover:bg-background-secondary"
            aria-label={isLeftCollapsed ? 'Expand left panel' : 'Collapse left panel'}
          >
            {isLeftCollapsed ? (
              <CaretRight size={10} weight="bold" />
            ) : (
              <CaretLeft size={10} weight="bold" />
            )}
          </button>
        </ResizableHandle>

        <ResizablePanel id="workspace-main" minSize="25%" className="min-h-0 min-w-0">
          <ResizablePanelGroup
            id="workspace-main-vertical"
            orientation="vertical"
            defaultLayout={{
              'workspace-upper': Math.max(100 - bottomSizePct, 40),
              'workspace-bottom': bottomSizePct
            }}
            onLayoutChanged={handleVerticalLayoutChanged}
          >
            <ResizablePanel id="workspace-upper" minSize="30%" className="min-h-0 min-w-0">
              <ResizablePanelGroup
                id="workspace-preview-group"
                orientation="horizontal"
                defaultLayout={{
                  'workspace-editor': Math.max(100 - rightSizePct, 40),
                  'workspace-right': rightSizePct
                }}
                onLayoutChanged={handlePreviewLayoutChanged}
              >
                <ResizablePanel
                  id="workspace-editor"
                  className="@container min-h-0 min-w-0 bg-background"
                >
                  <div className={PANE_BODY_CLASS}>{bottomCenter}</div>
                </ResizablePanel>

                <ResizableHandle
                  id="workspace-right-handle"
                  withHandle
                  className="group bg-border-subtle"
                >
                  <button
                    type="button"
                    onClick={handleTopCenterCollapseToggle}
                    onPointerDown={(event) => event.stopPropagation()}
                    className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border-subtle bg-background-elevated p-1 shadow-xs transition-colors hover:bg-background-secondary"
                    aria-label={
                      isTopCenterCollapsed ? 'Expand right panel' : 'Collapse right panel'
                    }
                  >
                    {isTopCenterCollapsed ? (
                      <CaretLeft size={10} weight="bold" />
                    ) : (
                      <CaretRight size={10} weight="bold" />
                    )}
                  </button>
                </ResizableHandle>

                <ResizablePanel
                  id="workspace-right"
                  panelRef={rightPanelRef}
                  defaultSize={`${rightSizePct}%`}
                  minSize={PANE_MIN_SIZE}
                  maxSize={PANE_MAX_SIZE}
                  collapsible
                  collapsedSize={0}
                  className="@container border-l border-border-subtle bg-background"
                >
                  <div className={PANE_BODY_CLASS}>{!isTopCenterCollapsed && topCenter}</div>
                </ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>

            <ResizableHandle
              id="workspace-bottom-handle"
              withHandle
              className="group bg-border-subtle"
            >
              <button
                type="button"
                onClick={handleBottomCollapseToggle}
                onPointerDown={(event) => event.stopPropagation()}
                className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border-subtle bg-background-elevated p-1 shadow-xs transition-colors hover:bg-background-secondary"
                aria-label={isBottomCollapsed ? 'Expand bottom panel' : 'Collapse bottom panel'}
              >
                {isBottomCollapsed ? (
                  <CaretUp size={10} weight="bold" />
                ) : (
                  <CaretDown size={10} weight="bold" />
                )}
              </button>
            </ResizableHandle>

            <ResizablePanel
              id="workspace-bottom"
              panelRef={bottomPanelRef}
              defaultSize={`${bottomSizePct}%`}
              minSize={PANE_MIN_SIZE}
              maxSize={PANE_MAX_SIZE}
              collapsible
              collapsedSize={0}
              className="@container border-t border-border-subtle bg-background-elevated"
            >
              <div className={PANE_BODY_CLASS}>{!isBottomCollapsed && bottom}</div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
