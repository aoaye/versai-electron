import React, { useMemo } from 'react'
import {
  PushPin,
  ClockCounterClockwise,
  ChartLineUp,
  CaretRight,
  CaretDown
} from '@phosphor-icons/react'
import { useSettingsStore } from '../../stores'
import { Button } from '../ui'
import type { QuickAccessSection } from '../../storage/localPreferences'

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
  /** Library section for persisted collapse state */
  section: QuickAccessSection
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
          <Button
            key={item.id}
            type="button"
            variant="ghost"
            size="sm"
            title={item.subtitle || item.title}
            onClick={() => onSelect(item.id)}
            className="max-w-[120px] truncate px-2xs py-[2px] h-auto min-h-0 rounded-sm text-[9px] font-medium border border-border-subtle bg-background-elevated text-text-primary hover:border-action-primary/40 hover:bg-action-primary/5 cursor-pointer transition-colors"
          >
            {item.title}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** Compact Pinned / Recent / Frequent chips — collapsed by default (VRS-061 polish). */
export const QuickAccessStrip: React.FC<QuickAccessStripProps> = ({
  pinned = [],
  recent = [],
  frequent = [],
  onSelect,
  section
}) => {
  const collapsed = useSettingsStore((s) => s.quickAccessCollapsed[section] ?? true)
  const setQuickAccessCollapsed = useSettingsStore((s) => s.setQuickAccessCollapsed)

  const totalCount = useMemo(
    () => Math.min(pinned.length, 8) + Math.min(recent.length, 8) + Math.min(frequent.length, 8),
    [pinned.length, recent.length, frequent.length]
  )

  if (!pinned.length && !recent.length && !frequent.length) return null

  const toggle = (): void => {
    void setQuickAccessCollapsed(section, !collapsed)
  }

  return (
    <div className="px-2xs pb-[3px] mb-0 flex flex-col gap-[3px] border-b border-border-subtle shrink-0">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={toggle}
        className="flex items-center gap-2xs w-full text-left px-2xs py-[2px] h-auto min-h-0 rounded-sm border-0 bg-transparent cursor-pointer hover:bg-background-secondary/60 transition-colors justify-start"
        aria-expanded={!collapsed}
        title={collapsed ? 'Expand Quick Access' : 'Collapse Quick Access'}
      >
        {collapsed ? (
          <CaretRight size={10} weight="bold" className="text-text-muted shrink-0" />
        ) : (
          <CaretDown size={10} weight="bold" className="text-text-muted shrink-0" />
        )}
        <span className="text-[9px] font-bold uppercase tracking-wide text-text-muted">
          Quick Access
        </span>
        <span className="text-[8px] text-text-muted/70 font-mono ml-auto tabular-nums">
          {totalCount}
        </span>
      </Button>
      {!collapsed && (
        <div className="flex flex-col gap-xs max-h-[96px] overflow-y-auto">
          <Row
            label="Pinned"
            icon={<PushPin size={10} weight="fill" />}
            items={pinned}
            onSelect={onSelect}
          />
          <Row
            label="Recent"
            icon={<ClockCounterClockwise size={10} weight="bold" />}
            items={recent}
            onSelect={onSelect}
          />
          <Row
            label="Frequent"
            icon={<ChartLineUp size={10} weight="bold" />}
            items={frequent}
            onSelect={onSelect}
          />
        </div>
      )}
    </div>
  )
}
