import React from 'react'

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  align?: 'left' | 'center' | 'right' | 'between'
}

export const Toolbar: React.FC<ToolbarProps> = ({
  children,
  align = 'left',
  className = '',
  ...props
}) => {
  const alignClasses = {
    left: 'justify-start',
    center: 'justify-center',
    right: 'justify-end',
    between: 'justify-between'
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-sm p-sm bg-background-elevated border border-border-subtle rounded-lg shadow-xs ${alignClasses[align]} ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}

export const ToolbarDivider: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className = '',
  ...props
}) => {
  return <div className={`w-[1px] h-lg bg-border-subtle ${className}`} {...props} />
}
