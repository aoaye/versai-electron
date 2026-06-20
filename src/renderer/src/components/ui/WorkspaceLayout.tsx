import React, { useState } from 'react'
import { CaretRight, CaretLeft, CaretDown, CaretUp } from '@phosphor-icons/react'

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
      {/* Left Panel (Service Flow + Library Browser) */}
      <div
        className={`flex flex-col border-r border-border-subtle bg-background-elevated transition-all duration-normal ease-standard overflow-hidden ${
          isLeftCollapsed ? 'w-0 border-r-0' : 'w-[320px]'
        }`}
      >
        {!isLeftCollapsed && <div className="flex-1 overflow-auto">{left}</div>}
      </div>

      {/* Left Panel Toggle Handle */}
      <button
        onClick={handleLeftCollapseToggle}
        className="absolute top-1/2 -translate-y-1/2 z-30 bg-background-elevated border border-border-subtle hover:bg-background-secondary p-1 rounded-r-md shadow-xs transition-all duration-normal"
        style={{
          left: isLeftCollapsed ? '0' : '320px'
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
          <div className="flex-1 overflow-auto bg-background">{bottomCenter}</div>

          {/* Right Column (Output Preview) */}
          <div
            className={`border-l border-border-subtle bg-background transition-all duration-normal ease-standard overflow-hidden ${
              isTopCenterCollapsed ? 'w-0 border-l-0' : 'w-[300px]'
            }`}
          >
            {!isTopCenterCollapsed && (
              <div className="flex-1 h-full overflow-auto">{topCenter}</div>
            )}
          </div>

          {/* Right Panel Toggle Handle */}
          <button
            onClick={handleTopCenterCollapseToggle}
            className="absolute top-1/2 -translate-y-1/2 z-30 bg-background-elevated border border-border-subtle hover:bg-background-secondary p-1 rounded-l-md shadow-xs transition-all duration-normal"
            style={{
              right: isTopCenterCollapsed ? '0' : '300px'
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
          >
            {isBottomCollapsed ? (
              <CaretUp size={10} weight="bold" />
            ) : (
              <CaretDown size={10} weight="bold" />
            )}
          </button>

          <div
            className={`border-t border-border-subtle bg-background-elevated transition-all duration-normal ease-standard overflow-hidden ${
              isBottomCollapsed ? 'h-0 border-t-0' : 'h-[180px]'
            }`}
          >
            {!isBottomCollapsed && <div className="flex-1 h-full overflow-auto">{bottom}</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
