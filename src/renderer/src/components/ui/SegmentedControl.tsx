import React from 'react'
import { ToggleGroup, ToggleGroupItem } from './shadcn/toggle-group'
import { cn } from '@/lib/utils'

export interface SegmentedControlItem {
  id: string
  label: string
  icon?: React.ReactNode
  title?: string
  disabled?: boolean
  'data-testid'?: string
}

export interface SegmentedControlProps {
  items: SegmentedControlItem[]
  value: string
  onChange: (value: string) => void
  size?: 'xs' | 'sm'
  fullWidth?: boolean
  iconOnly?: boolean
  className?: string
  /** Accessible name when more than one segmented control is on screen. */
  'aria-label'?: string
}

const ITEM_SIZE_CLASSES = {
  xs: 'px-sm py-2xs text-2xs',
  sm: 'px-md py-xs text-xs'
} as const

export const SegmentedControl: React.FC<SegmentedControlProps> = ({
  items,
  value,
  onChange,
  size = 'xs',
  fullWidth = false,
  iconOnly = false,
  className,
  'aria-label': ariaLabel = 'Segmented control'
}) => {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next)
      }}
      className={cn(
        'inline-flex items-center rounded-lg border border-transparent bg-background-secondary p-3xs gap-4xs',
        fullWidth && 'w-full',
        className
      )}
      aria-label={ariaLabel}
    >
      {items.map((item) => (
        <ToggleGroupItem
          key={item.id}
          value={item.id}
          disabled={item.disabled}
          title={item.title ?? (iconOnly ? item.label : undefined)}
          aria-label={item.label}
          data-testid={item['data-testid']}
          className={cn(
            'h-auto min-w-0 font-semibold rounded-md gap-2xs text-text-secondary data-[state=on]:bg-background-elevated data-[state=on]:text-text-primary data-[state=on]:shadow-xs',
            fullWidth && 'flex-1',
            iconOnly ? 'px-xs py-2xs' : ITEM_SIZE_CLASSES[size]
          )}
        >
          {item.icon}
          {!iconOnly && (
            <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{item.label}</span>
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
