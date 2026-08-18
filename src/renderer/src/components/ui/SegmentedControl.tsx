import React from 'react'
import { ToggleGroup, ToggleGroupItem } from './shadcn/toggle-group'
import { cn } from '@/lib/utils'

export interface SegmentedControlItem {
  id: string
  label: string
}

export interface SegmentedControlProps {
  items: SegmentedControlItem[]
  value: string
  onChange: (value: string) => void
  className?: string
}

export const SegmentedControl: React.FC<SegmentedControlProps> = ({
  items,
  value,
  onChange,
  className
}) => {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next)
      }}
      className={cn('inline-flex', className)}
      aria-label="Segmented control"
    >
      {items.map((item) => (
        <ToggleGroupItem
          key={item.id}
          value={item.id}
          aria-label={item.label}
          className="text-xs font-semibold data-[state=on]:bg-action-primary data-[state=on]:text-white"
        >
          {item.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
