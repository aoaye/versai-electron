import React from 'react'

export interface SplitPaneProps {
  left: React.ReactNode
  right: React.ReactNode
  split?: 'horizontal' | 'vertical'
  className?: string
  leftWidth?: string // e.g. "30%" or "250px"
}

export const SplitPane: React.FC<SplitPaneProps> = ({
  left,
  right,
  split = 'vertical',
  className = '',
  leftWidth = '30%'
}) => {
  const isVertical = split === 'vertical'

  return (
    <div
      className={`flex w-full h-full border border-border-subtle rounded-lg overflow-hidden bg-background ${
        isVertical ? 'flex-row' : 'flex-col'
      } ${className}`}
    >
      <div
        style={{
          flexBasis: leftWidth,
          flexGrow: 0,
          flexShrink: 0
        }}
        className={`bg-background-elevated overflow-auto ${
          isVertical ? 'border-r border-border-subtle' : 'border-b border-border-subtle'
        }`}
      >
        {left}
      </div>
      <div className="flex-1 overflow-auto bg-background">{right}</div>
    </div>
  )
}
