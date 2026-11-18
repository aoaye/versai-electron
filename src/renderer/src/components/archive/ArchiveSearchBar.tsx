import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Funnel } from '@phosphor-icons/react'
import { ARCHIVE_SOURCE_KEYS, type ArchiveSourceKey } from '../../../../shared/serviceArchive'
import { Button, Input } from '../ui'
import {
  ARCHIVE_SOURCE_KEY_LABEL,
  computeArchiveDatePresetRange,
  type ArchiveDatePreset
} from './labels'
import type { ArchiveSearchDraftFilters } from '../../stores/archiveStore'

export interface ArchiveSearchBarProps {
  searchText: string
  filters: ArchiveSearchDraftFilters
  loading: boolean
  onTextChange: (text: string) => void
  onToggleSourceKey: (key: ArchiveSourceKey) => void
  onSetDateFrom: (value: string | null) => void
  onSetDateTo: (value: string | null) => void
  onClearFilters: () => void
  onSubmit: () => void
  onClear: () => void
}

const SEARCH_DEBOUNCE_MS = 220

export function ArchiveSearchBar({
  searchText,
  filters,
  loading,
  onTextChange,
  onToggleSourceKey,
  onSetDateFrom,
  onSetDateTo,
  onClearFilters,
  onSubmit,
  onClear
}: ArchiveSearchBarProps): React.ReactElement {
  const timerRef = useRef<number | null>(null)
  const submitRef = useRef(onSubmit)
  useEffect(() => {
    submitRef.current = onSubmit
  }, [onSubmit])

  const scheduleSubmit = useCallback(() => {
    if (typeof window === 'undefined') return
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      submitRef.current()
    }, SEARCH_DEBOUNCE_MS)
  }, [])

  useEffect(
    () => () => {
      if (typeof window !== 'undefined' && timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    },
    []
  )

  const handleTextChange = (value: string): void => {
    onTextChange(value)
    scheduleSubmit()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (typeof window !== 'undefined' && timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      onSubmit()
      return
    }
    if (event.key === 'Escape' && searchText.length > 0) {
      event.preventDefault()
      onClear()
    }
  }

  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeFilterCount = filters.sourceKeys.length + (filters.dateFrom || filters.dateTo ? 1 : 0)

  const sevenDayRange = computeArchiveDatePresetRange('7d')
  const monthRange = computeArchiveDatePresetRange('month')
  const activePreset: ArchiveDatePreset | null =
    filters.dateFrom === sevenDayRange.dateFrom && filters.dateTo === sevenDayRange.dateTo
      ? '7d'
      : filters.dateFrom === monthRange.dateFrom && filters.dateTo === monthRange.dateTo
        ? 'month'
        : null

  const applyDatePreset = (preset: ArchiveDatePreset): void => {
    const range = computeArchiveDatePresetRange(preset)
    onSetDateFrom(range.dateFrom)
    onSetDateTo(range.dateTo)
    scheduleSubmit()
  }

  return (
    <div
      className="flex flex-col gap-2xs"
      data-testid="archive-search-bar"
      role="search"
      aria-label="Search archived services"
    >
      <div className="flex items-center gap-2xs">
        <Input
          type="search"
          value={searchText}
          onChange={(event) => handleTextChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search transcripts, topics, notes…"
          className="h-7 text-[11px]"
          aria-label="Archive search query"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`h-7 text-[10px] gap-1 shrink-0 border ${
            filtersOpen || activeFilterCount > 0
              ? 'border-action-primary/50 bg-action-primary/10 text-action-primary'
              : 'border-border-subtle text-text-secondary'
          }`}
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          aria-controls="archive-search-filters-panel"
          data-testid="archive-filters-toggle"
        >
          <Funnel size={11} />
          <span>Filters</span>
          {activeFilterCount > 0 ? (
            <span
              data-testid="archive-filters-badge"
              className="rounded-full bg-action-primary px-1 text-[9px] font-bold text-white tabular-nums"
            >
              {activeFilterCount}
            </span>
          ) : null}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 text-[10px] shrink-0"
          onClick={onSubmit}
          disabled={loading}
          aria-label="Run archive search"
        >
          {loading ? 'Searching…' : 'Search'}
        </Button>
        {searchText.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-[10px] shrink-0"
            onClick={onClear}
            disabled={loading}
            aria-label="Clear archive search"
          >
            Clear
          </Button>
        ) : null}
      </div>

      {filtersOpen ? (
        <div
          id="archive-search-filters-panel"
          data-testid="archive-filters-panel"
          className="flex flex-col gap-2xs rounded border border-border-subtle bg-background-elevated/60 p-2xs"
        >
          <div className="flex flex-wrap items-center gap-2xs">
            <span className="text-[9px] font-semibold uppercase tracking-wide text-text-muted">
              Sources
            </span>
            {ARCHIVE_SOURCE_KEYS.map((key) => {
              const isActive = filters.sourceKeys.includes(key)
              return (
                <Button
                  key={key}
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-pressed={isActive}
                  onClick={() => {
                    onToggleSourceKey(key)
                    scheduleSubmit()
                  }}
                  data-testid="archive-search-source-chip"
                  className={[
                    'h-auto rounded-sm border px-2xs py-[1px] text-[9px] font-semibold uppercase tracking-wide transition-colors',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary/70',
                    isActive
                      ? 'border-action-primary/60 bg-action-primary/15 text-action-primary hover:bg-action-primary/15'
                      : 'border-border-subtle bg-background-elevated text-text-secondary hover:border-border-strong hover:bg-background-elevated'
                  ].join(' ')}
                >
                  {ARCHIVE_SOURCE_KEY_LABEL[key]}
                </Button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2xs">
            <span className="text-[9px] font-semibold uppercase tracking-wide text-text-muted">
              Date
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={activePreset === '7d'}
              onClick={() => applyDatePreset('7d')}
              data-testid="archive-date-preset-7d"
              className={`h-6 rounded-sm border px-2xs text-[9px] font-semibold ${
                activePreset === '7d'
                  ? 'border-action-primary/60 bg-action-primary/15 text-action-primary'
                  : 'border-border-subtle text-text-secondary'
              }`}
            >
              Last 7 days
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={activePreset === 'month'}
              onClick={() => applyDatePreset('month')}
              data-testid="archive-date-preset-month"
              className={`h-6 rounded-sm border px-2xs text-[9px] font-semibold ${
                activePreset === 'month'
                  ? 'border-action-primary/60 bg-action-primary/15 text-action-primary'
                  : 'border-border-subtle text-text-secondary'
              }`}
            >
              This month
            </Button>
            <Input
              id="archive-search-date-from"
              type="date"
              value={filters.dateFrom ?? ''}
              onChange={(event) => {
                onSetDateFrom(event.target.value || null)
                scheduleSubmit()
              }}
              className="h-6 w-28 text-[10px]"
              aria-label="Filter by services on or after"
            />
            <span className="text-[9px] text-text-muted">to</span>
            <Input
              id="archive-search-date-to"
              type="date"
              value={filters.dateTo ?? ''}
              onChange={(event) => {
                onSetDateTo(event.target.value || null)
                scheduleSubmit()
              }}
              className="h-6 w-28 text-[10px]"
              aria-label="Filter by services on or before"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px]"
              onClick={() => {
                onClearFilters()
                scheduleSubmit()
              }}
              aria-label="Clear archive filters"
            >
              Reset
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
