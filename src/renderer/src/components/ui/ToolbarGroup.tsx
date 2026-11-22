import React from 'react'
import { cn } from '@/lib/utils'

export interface ToolbarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode
  divided?: boolean
}

/**
 * Compact pill container for contextual toolbar actions with optional hairline vertical dividers.
 */
export const ToolbarGroup: React.FC<ToolbarGroupProps> = ({
  children,
  divided = false,
  className,
  ...props
}) => {
  const items = React.Children.toArray(children).filter(
    (child) => child !== null && child !== undefined && typeof child !== 'boolean'
  )

  return (
    <div
      role="group"
      className={cn(
        'inline-flex items-center rounded-pill border border-border-subtle bg-background-secondary/80 p-3xs gap-4xs select-none shrink-0 [&>button]:rounded-pill',
        className
      )}
      {...props}
    >
      {divided
        ? items.map((child, index) => (
            <React.Fragment key={index}>
              {index > 0 ? <ToolbarGroupDivider /> : null}
              {child}
            </React.Fragment>
          ))
        : items}
    </div>
  )
}

export const ToolbarGroupDivider: React.FC<{ className?: string }> = ({ className }) => (
  <span
    aria-hidden="true"
    className={cn('mx-2xs h-3.5 w-[1px] shrink-0 bg-border-subtle', className)}
  />
)
