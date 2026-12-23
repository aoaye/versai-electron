import { createPortal } from 'react-dom'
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
  toggleHost?: HTMLElement | null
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
      <div className="flex items-center gap-2xs px-2xs text-[11px] font-medium text-text-muted">
        {icon}
        {label}
      </div>
      <div className="flex flex-wrap gap-[3px]">
        {items.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant="ghost"
            size="sm"
            title={item.subtitle || item.title}
            onClick={() => onSelect(item.id)}
            className="max-w-[120px] truncate px-2xs py-[2px] h-auto min-h-0 rounded-sm text-[11px] font-medium bg-background-secondary/60 text-text-primary hover:border-action-primary/40 hover:bg-action-primary/5 cursor-pointer transition-colors"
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
  toggleHost,
  pinned = [],
  recent = [],
  frequent = [],
  onSelect,
  section
}) => {
  const collapsed = useSettingsStore((s) => s.quickAccessCollapsed[section] ?? true)
  const setQuickAccessCollapsed = useSettingsStore((s) => s.setQuickAccessCollapsed)

  const groups = useMemo(() => {
    const seen = new Set<string>()
    const unique = (entries: QuickAccessItem[]): QuickAccessItem[] =>
      entries.filter(({ id }) => {
        if (seen.has(id)) return false
        seen.add(id)
        return true
      })
    return [
      { label: 'Pinned', Icon: PushPin, items: unique(pinned.slice(0, 8)) },
      { label: 'Recent', Icon: ClockCounterClockwise, items: unique(recent.slice(0, 8)) },
      { label: 'Frequent', Icon: ChartLineUp, items: unique(frequent.slice(0, 8)) }
    ]
  }, [pinned, recent, frequent])

  if (!pinned.length && !recent.length && !frequent.length) return null

  const toggle = (): void => {
    void setQuickAccessCollapsed(section, !collapsed)
  }

  const headerToggle =
    toggleHost &&
    createPortal(
      <Button
        size="xs"
        type="button"
        variant="ghost"
        className="size-7 p-0"
        aria-label="Quick Access"
        title={collapsed ? 'Expand Quick Access' : 'Collapse Quick Access'}
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        <PushPin weight={collapsed ? 'regular' : 'fill'} />
      </Button>,
      toggleHost
    )

  return (
    <>
      {headerToggle}
      {(!headerToggle || !collapsed) && (
        <div className="px-2xs pb-[3px] mb-0 flex flex-col gap-[3px] border-b border-border-subtle shrink-0">
          {!headerToggle && (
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
              <span className="text-[11px] font-medium text-text-secondary">Quick Access</span>
              <span className="text-[11px] text-text-muted ml-auto tabular-nums">
                {groups.reduce((total, group) => total + group.items.length, 0)}
              </span>
            </Button>
          )}
          {!collapsed && (
            <div className="flex flex-col gap-xs max-h-[min(96px,32cqh)] overflow-y-auto">
              {groups.map(({ label, Icon, items }) => (
                <Row
                  key={label}
                  label={label}
                  icon={<Icon size={12} />}
                  items={items}
                  onSelect={onSelect}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  )
}
