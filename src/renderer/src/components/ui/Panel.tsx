import React from 'react'

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'flat' | 'elevated' | 'secondary' | 'tertiary'
}

export const Panel: React.FC<PanelProps> = ({
  children,
  variant = 'flat',
  className = '',
  ...props
}) => {
  const variantClasses = {
    flat: 'bg-background border border-border-subtle',
    elevated: 'bg-background-elevated border border-border-subtle shadow-md rounded-lg',
    secondary: 'bg-background-secondary border border-border-subtle',
    tertiary: 'bg-background-tertiary border border-border-subtle'
  }

  return (
    <div className={`p-lg rounded-lg ${variantClasses[variant]} ${className}`} {...props}>
      {children}
    </div>
  )
}
