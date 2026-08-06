import React, { useMemo, useState } from 'react'
import {
  PushPin,
  ClockCounterClockwise,
  ChartLineUp,
  CaretRight,
  CaretDown
} from '@phosphor-icons/react'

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
  /** Persist key so Song vs Media panels remember independently (optional) */
  storageKey?: string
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

function readCollapsed(storageKey: string | undefined): boolean {
  if (!storageKey || typeof localStorage === 'undefined') return true
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return true
    return raw === '1'
  } catch {
    return true
  }
}

/** Compact Pinned / Recent / Frequent chips — collapsed by default (VRS-061 polish). */
export const QuickAccessStrip: React.FC<QuickAccessStripProps> = ({
  pinned = [],
  recent = [],
  frequent = [],
  onSelect,
  storageKey
}) => {
  const [collapsed, setCollapsed] = useState(() => readCollapsed(storageKey))

  const totalCount = useMemo(
    () => Math.min(pinned.length, 8) + Math.min(recent.length, 8) + Math.min(frequent.length, 8),
    [pinned.length, recent.length, frequent.length]
  )

  if (!pinned.length && !recent.length && !frequent.length) return null

  const toggle = (): void => {
    setCollapsed((prev) => {
      const next = !prev
      if (storageKey) {
        try {
          localStorage.setItem(storageKey, next ? '1' : '0')
        } catch {
          /* ignore */
        }
      }
      return next
    })
  }

  return (
    <div className="px-xs pb-xs mb-2xs flex flex-col gap-2xs border-b border-border-subtle shrink-0">
      <button
        type="button"
        onClick={toggle}
        className="flex items-center gap-2xs w-full text-left px-2xs py-[3px] rounded-sm border-0 bg-transparent cursor-pointer hover:bg-background-secondary/60 transition-colors"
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
      </button>

      {!collapsed && (
        <div className="flex flex-col gap-xs pl-2xs">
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
      )}
    </div>
  )
}
