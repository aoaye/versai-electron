import React from 'react'
import { PushPin, ClockCounterClockwise, ChartLineUp } from '@phosphor-icons/react'

export interface QuickAccessItem {
  id: string
  title: string
  subtitle?: string
}

interface QuickAccessStripProps {
  pinned?: QuickAccessItem[]
  recent?: QuickAccessItem[]
  frequent?: QuickAccessItem[]
  onSelect: (id: string) => void
}

function Row({
  label,
  icon,
  items,
  onSelect
}: {
  label: string
  icon: React.ReactNode
  items: QuickAccessItem[]
  onSelect: (id: string) => void
}): React.ReactElement | null {
  if (!items.length) return null
  return (
    <div className="flex flex-col gap-[2px]">
      <div className="flex items-center gap-2xs px-2xs text-[8px] font-bold uppercase tracking-wide text-text-muted">
        {icon}
        {label}
      </div>
      <div className="flex flex-wrap gap-[3px]">
        {items.slice(0, 8).map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.subtitle || item.title}
            onClick={() => onSelect(item.id)}
            className="max-w-[120px] truncate px-2xs py-[2px] rounded-sm text-[9px] font-medium border border-border-subtle bg-background-elevated text-text-primary hover:border-action-primary/40 hover:bg-action-primary/5 cursor-pointer transition-colors"
          >
            {item.title}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Compact Pinned / Recent / Frequent chips for library panels (VRS-061). */
export const QuickAccessStrip: React.FC<QuickAccessStripProps> = ({
  pinned = [],
  recent = [],
  frequent = [],
  onSelect
}) => {
  if (!pinned.length && !recent.length && !frequent.length) return null

  return (
    <div className="px-xs pb-xs mb-2xs flex flex-col gap-xs border-b border-border-subtle shrink-0">
      <Row
        label="Pinned"
        icon={<PushPin size={9} weight="fill" />}
        items={pinned}
        onSelect={onSelect}
      />
      <Row
        label="Recent"
        icon={<ClockCounterClockwise size={9} weight="bold" />}
        items={recent}
        onSelect={onSelect}
      />
      <Row
        label="Frequent"
        icon={<ChartLineUp size={9} weight="bold" />}
        items={frequent}
        onSelect={onSelect}
      />
    </div>
  )
}
