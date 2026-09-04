import React, { useCallback, useEffect, useRef } from 'react'
import { ARCHIVE_SOURCE_KEYS, type ArchiveSourceKey } from '../../../../shared/serviceArchive'
import { Button, Input } from '../ui'
import { ARCHIVE_SOURCE_KEY_LABEL } from './labels'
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
          className="h-7 text-[10px]"
          onClick={onSubmit}
          disabled={loading}
          aria-label="Run archive search"
        >
          {loading ? 'Searching…' : 'Search'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 text-[10px]"
          onClick={onClear}
          disabled={loading && searchText.length === 0}
          aria-label="Clear archive search"
        >
          Clear
        </Button>
      </div>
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
        <label
          className="flex items-center gap-[4px] text-[9px] font-semibold uppercase tracking-wide text-text-muted"
          htmlFor="archive-search-date-from"
        >
          From
        </label>
        <Input
          id="archive-search-date-from"
          type="date"
          value={filters.dateFrom ?? ''}
          onChange={(event) => {
            onSetDateFrom(event.target.value || null)
            scheduleSubmit()
          }}
          className="h-6 w-32 text-[10px]"
          aria-label="Filter by services on or after"
        />
        <label
          className="flex items-center gap-[4px] text-[9px] font-semibold uppercase tracking-wide text-text-muted"
          htmlFor="archive-search-date-to"
        >
          To
        </label>
        <Input
          id="archive-search-date-to"
          type="date"
          value={filters.dateTo ?? ''}
          onChange={(event) => {
            onSetDateTo(event.target.value || null)
            scheduleSubmit()
          }}
          className="h-6 w-32 text-[10px]"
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
          Reset filters
        </Button>
      </div>
    </div>
  )
}
