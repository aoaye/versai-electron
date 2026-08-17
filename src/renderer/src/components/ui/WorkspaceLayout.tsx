import React, { useState } from 'react'
import { CaretRight, CaretLeft, CaretDown, CaretUp } from '@phosphor-icons/react'

export const LEFT_PANEL_WIDTH_PX = 320
export const RIGHT_PANEL_WIDTH_PX = 300
export const BOTTOM_PANEL_HEIGHT_PX = 260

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
  onBottomCollapseChange
}) => {
  const [localLeftCollapsed, setLocalLeftCollapsed] = useState(false)
  const [localTopCenterCollapsed, setLocalTopCenterCollapsed] = useState(false)
  const [localBottomCollapsed, setLocalBottomCollapsed] = useState(false)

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

  return (
    <div className="flex w-full h-full bg-background overflow-hidden text-text-primary rounded-lg border border-border-subtle relative">
      {/* Left Panel (Agenda + Library Browser) */}
      <div
        className="flex flex-col shrink-0 border-r border-border-subtle bg-background-elevated transition-all duration-normal ease-standard overflow-hidden"
        style={{
          width: isLeftCollapsed ? 0 : LEFT_PANEL_WIDTH_PX,
          borderRightWidth: isLeftCollapsed ? 0 : undefined
        }}
      >
        {!isLeftCollapsed && <div className="flex-1 min-h-0 min-w-0 overflow-auto">{left}</div>}
      </div>

      {/* Left Panel Toggle Handle */}
      <button
        onClick={handleLeftCollapseToggle}
        className="absolute top-1/2 -translate-y-1/2 z-30 bg-background-elevated border border-border-subtle hover:bg-background-secondary p-1 rounded-r-md shadow-xs transition-all duration-normal"
        aria-label={isLeftCollapsed ? 'Expand left panel' : 'Collapse left panel'}
        style={{
          left: isLeftCollapsed ? 0 : LEFT_PANEL_WIDTH_PX
        }}
      >
        {isLeftCollapsed ? (
          <CaretRight size={10} weight="bold" />
        ) : (
          <CaretLeft size={10} weight="bold" />
        )}
      </button>

      {/* Main Right Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative bg-background">
        {/* Upper Area (Slide Editor + Output Preview on Right) */}
        <div className="flex-1 flex flex-row min-w-0 min-h-0 relative">
          {/* Center Column (Slide/Song Editor) */}
          <div className="flex-1 min-h-0 min-w-0 overflow-auto bg-background">{bottomCenter}</div>

          {/* Right Column (Output Preview) */}
          <div
            className="shrink-0 border-l border-border-subtle bg-background transition-all duration-normal ease-standard overflow-hidden"
            style={{
              width: isTopCenterCollapsed ? 0 : RIGHT_PANEL_WIDTH_PX,
              borderLeftWidth: isTopCenterCollapsed ? 0 : undefined
            }}
          >
            {!isTopCenterCollapsed && (
              <div className="flex-1 h-full min-h-0 min-w-0 overflow-auto">{topCenter}</div>
            )}
          </div>

          {/* Right Panel Toggle Handle */}
          <button
            onClick={handleTopCenterCollapseToggle}
            className="absolute top-1/2 -translate-y-1/2 z-30 bg-background-elevated border border-border-subtle hover:bg-background-secondary p-1 rounded-l-md shadow-xs transition-all duration-normal"
            aria-label={isTopCenterCollapsed ? 'Expand right panel' : 'Collapse right panel'}
            style={{
              right: isTopCenterCollapsed ? 0 : RIGHT_PANEL_WIDTH_PX
            }}
          >
            {isTopCenterCollapsed ? (
              <CaretLeft size={10} weight="bold" />
            ) : (
              <CaretRight size={10} weight="bold" />
            )}
          </button>
        </div>

        {/* Lower Area (Media Browser) */}
        <div className="relative flex flex-col">
          {/* Bottom Panel Toggle Handle */}
          <button
            onClick={handleBottomCollapseToggle}
            className="absolute -top-[22px] left-1/2 -translate-x-1/2 z-30 bg-background-elevated border border-border-subtle hover:bg-background-secondary px-sm py-2xs rounded-t-md shadow-xs transition-all duration-normal"
            aria-label={isBottomCollapsed ? 'Expand bottom panel' : 'Collapse bottom panel'}
          >
            {isBottomCollapsed ? (
              <CaretUp size={10} weight="bold" />
            ) : (
              <CaretDown size={10} weight="bold" />
            )}
          </button>

          <div
            className="shrink-0 border-t border-border-subtle bg-background-elevated transition-all duration-normal ease-standard overflow-hidden"
            style={{
              height: isBottomCollapsed ? 0 : BOTTOM_PANEL_HEIGHT_PX,
              borderTopWidth: isBottomCollapsed ? 0 : undefined
            }}
          >
            {!isBottomCollapsed && (
              <div className="flex-1 h-full min-h-0 min-w-0 overflow-auto">{bottom}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
