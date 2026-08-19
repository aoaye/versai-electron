import React from 'react'
import { ToggleGroup, ToggleGroupItem } from './shadcn/toggle-group'
import { cn } from '@/lib/utils'

export interface SegmentedControlItem {
  id: string
  label: string
  disabled?: boolean
  'data-testid'?: string
}

export interface SegmentedControlProps {
  items: SegmentedControlItem[]
  value: string
  onChange: (value: string) => void
  className?: string
  /** Accessible name when more than one segmented control is on screen. */
  'aria-label'?: string
}

export const SegmentedControl: React.FC<SegmentedControlProps> = ({
  items,
  value,
  onChange,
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
      className={cn('inline-flex', className)}
      aria-label={ariaLabel}
    >
      {items.map((item) => (
        <ToggleGroupItem
          key={item.id}
          value={item.id}
          disabled={item.disabled}
          aria-label={item.label}
          data-testid={item['data-testid']}
          className="flex-1 h-auto min-w-0 py-2xs text-[10px] font-semibold rounded-pill data-[state=on]:bg-action-primary data-[state=on]:text-white"
        >
          {item.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
