import { canExportReview } from '../../../../shared/serviceArchive/types'
import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowClockwise,
  CaretDown,
  Copy,
  DotsThree,
  Export,
  PencilSimple,
  SidebarSimple,
  Sparkle,
  Trash
} from '@phosphor-icons/react'
import { Button, Input } from '../ui'
import type { ArchivedServiceSummary } from '../../../../shared/serviceArchive'
import { archiveServiceTitle, formatArchiveDate, formatServiceDuration } from './labels'

const reviewExports = [
  ['guide-pdf', 'Study Guide (PDF)'],
  ['guide-md', 'Study Guide (Markdown)'],
  ['chapters', 'YouTube Chapters'],
  ['markers-csv', 'Editor Markers (CSV)'],
  ['markers-edl', 'Editor Markers (EDL)']
] as const
export type ReviewExport =
  (typeof reviewExports)[number][0] | 'recap' | 'songs' | 'raw-md' | 'raw-json'

const SERVICE_TYPE_PRESETS = ['Sunday Service', 'Midweek', 'Youth', 'Prayer Night', 'Special']

export interface ServiceHeaderBarProps {
  summary: ArchivedServiceSummary
  compact?: boolean
  leftCollapsed: boolean
  rightCollapsed: boolean
  previewing?: boolean
  onReviewExport: (format: ReviewExport) => void
  slmConnected?: boolean
  hasSongs: boolean
  hasTranscript: boolean
  onToggleLeft: () => void
  onToggleRight: () => void
  onUpdateMetadata: (patch: {
    title?: string
    series?: string | null
    serviceType?: string | null
    tags?: string[]
  }) => Promise<void>
  onRefresh: () => void
  onReindex: () => void
  onOpenLearnedPatterns?: () => void
  onDelete: () => void
}

function formatTimeRange(startedAt: string | null, endedAt: string | null): string {
  if (!startedAt) return ''
  const s = new Date(startedAt)
  if (Number.isNaN(s.getTime())) return ''
  const fmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
  const startLabel = fmt.format(s)
  if (!endedAt) return startLabel
  const e = new Date(endedAt)
  if (Number.isNaN(e.getTime())) return startLabel
  const dur = formatServiceDuration(startedAt, endedAt)
  return dur ? `${startLabel}–${fmt.format(e)} (${dur})` : `${startLabel}–${fmt.format(e)}`
}

export function ServiceHeaderBar({
  summary,
  compact,
  leftCollapsed,
  rightCollapsed,
  previewing,
  onReviewExport,
  slmConnected = false,
  hasSongs,
  hasTranscript,
  onToggleLeft,
  onToggleRight,
  onUpdateMetadata,
  onRefresh,
  onReindex,
  onOpenLearnedPatterns,
  onDelete
}: ServiceHeaderBarProps): React.ReactElement {
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(archiveServiceTitle(summary))
  const [editingSeries, setEditingSeries] = useState(false)
  const [seriesDraft, setSeriesDraft] = useState(summary.series ?? '')
  const [addingTag, setAddingTag] = useState(false)
  const [tagDraft, setTagDraft] = useState('')
  const [showTypeMenu, setShowTypeMenu] = useState(false)
  const [showExportMenu, setShowExportMenu] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const exportTrigger = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const menu = menuRef.current
    const parent = headerRef.current?.parentElement
    if (!showExportMenu || !menu || !parent) return
    const fit = (): void => {
      const space = parent.getBoundingClientRect().bottom - menu.getBoundingClientRect().top - 6
      if (space > 0) menu.style.maxHeight = space + 'px'
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(parent)
    if (headerRef.current) observer.observe(headerRef.current)
    return () => observer.disconnect()
  }, [showExportMenu])
  const headerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!showTypeMenu && !showExportMenu && !showMoreMenu) return
    const onPointerDown = (e: MouseEvent): void => {
      if (!headerRef.current?.contains(e.target as Node)) {
        setShowTypeMenu(false)
        setShowExportMenu(false)
        setShowMoreMenu(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (showExportMenu) exportTrigger.current?.focus()
        setShowTypeMenu(false)
        setShowExportMenu(false)
        setShowMoreMenu(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [showTypeMenu, showExportMenu, showMoreMenu])

  const [prevSummaryKey, setPrevSummaryKey] = useState(
    `${summary.serviceRunId}|${summary.title ?? ''}|${summary.series ?? ''}`
  )
  const summaryKey = `${summary.serviceRunId}|${summary.title ?? ''}|${summary.series ?? ''}`
  if (prevSummaryKey !== summaryKey) {
    setPrevSummaryKey(summaryKey)
    setTitleDraft(archiveServiceTitle(summary))
    setSeriesDraft(summary.series ?? '')
    setEditingTitle(false)
    setEditingSeries(false)
    setShowTypeMenu(false)
    setShowExportMenu(false)
    setShowMoreMenu(false)
  }

  useEffect(() => {
    if (editingTitle) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editingTitle])

  const restoreEditFocus = useRef<'title' | 'series' | null>(null)
  const titleButton = useRef<HTMLButtonElement>(null)
  const seriesButton = useRef<HTMLButtonElement>(null)
  React.useLayoutEffect(() => {
    if (restoreEditFocus.current === 'title' && !editingTitle) titleButton.current?.focus()
    if (restoreEditFocus.current === 'series' && !editingSeries) seriesButton.current?.focus()
    restoreEditFocus.current = null
  }, [editingTitle, editingSeries])

  const commitTitle = async (): Promise<void> => {
    const trimmed = titleDraft.trim()
    setEditingTitle(false)
    if (!trimmed || trimmed === archiveServiceTitle(summary)) {
      setTitleDraft(archiveServiceTitle(summary))
      return
    }
    await onUpdateMetadata({ title: trimmed })
  }

  const commitSeries = async (): Promise<void> => {
    const trimmed = seriesDraft.trim()
    setEditingSeries(false)
    if ((trimmed || null) === (summary.series ?? null)) return
    await onUpdateMetadata({ series: trimmed || null })
  }

  const commitAddTag = async (): Promise<void> => {
    const clean = tagDraft.replace(/\s+/gu, ' ').trim().slice(0, 40)
    setAddingTag(false)
    setTagDraft('')
    if (!clean) return
    const existing = summary.tags ?? []
    if (existing.some((t) => t.toLowerCase() === clean.toLowerCase())) return
    await onUpdateMetadata({ tags: [...existing, clean] })
  }

  const removeTag = async (tagToRemove: string): Promise<void> => {
    const next = (summary.tags ?? []).filter((t) => t !== tagToRemove)
    await onUpdateMetadata({ tags: next })
  }

  const dateLabel = formatArchiveDate(summary.startedAt)
  const timeRange = formatTimeRange(summary.startedAt, summary.endedAt)

  return (
    <header
      ref={headerRef}
      className="flex shrink-0 flex-wrap items-start justify-between gap-sm border-b border-border-subtle bg-background-primary px-md py-sm"
      data-testid="service-header-bar"
    >
      <div className="flex min-w-0 flex-[1_1_14rem] items-start gap-2">
        {!compact && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={leftCollapsed ? 'Show past services' : 'Hide past services'}
            title={leftCollapsed ? 'Show past services' : 'Hide past services'}
            data-testid="archive-toggle-left"
            onClick={onToggleLeft}
            className="mt-1 shrink-0"
          >
            <SidebarSimple size={15} />
          </Button>
        )}

        <div className="min-w-0 flex-1">
          {editingTitle ? (
            <Input
              ref={inputRef}
              value={titleDraft}
              maxLength={200}
              aria-label="Service title"
              data-testid="service-title-input"
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Enter') restoreEditFocus.current = 'title'
                if (e.key === 'Enter') void commitTitle()
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setTitleDraft(archiveServiceTitle(summary))
                  setEditingTitle(false)
                }
              }}
              className="h-8 max-w-md text-[18px] font-bold tracking-tight"
            />
          ) : (
            // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
            <button
              type="button"
              ref={titleButton}
              data-testid="service-title-heading"
              onClick={() => setEditingTitle(true)}
              title="Click to rename service"
              className="group inline-flex max-w-full items-center gap-2 text-left"
            >
              <span className="truncate border-b-2 border-dashed border-text-muted/60 pb-[1px] text-[18px] font-bold tracking-tight text-text-primary group-hover:border-action-primary">
                {archiveServiceTitle(summary)}
              </span>
              <PencilSimple
                size={15}
                weight="bold"
                className="shrink-0 text-text-muted transition-colors group-hover:text-action-primary"
              />
            </button>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
            <span>
              {dateLabel}
              {timeRange ? ` · ${timeRange}` : ''}
            </span>

            {/* Clickable Series pill */}
            {editingSeries ? (
              <Input
                value={seriesDraft}
                maxLength={80}
                autoFocus
                placeholder="Series name…"
                aria-label="Series"
                onChange={(e) => setSeriesDraft(e.target.value)}
                onBlur={() => void commitSeries()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'Enter') restoreEditFocus.current = 'series'
                  if (e.key === 'Enter') void commitSeries()
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setSeriesDraft(summary.series ?? '')
                    setEditingSeries(false)
                  }
                }}
                className="h-5 w-36 text-[10px]"
              />
            ) : (
              // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
              <button
                type="button"
                ref={seriesButton}
                data-testid="service-series-pill"
                onClick={() => setEditingSeries(true)}
                className="rounded-full border border-border-subtle bg-background-secondary/70 px-2 py-[1px] text-[10px] font-medium text-text-secondary hover:border-border-strong hover:text-text-primary"
              >
                {summary.series ? summary.series : '+ Series'}
              </button>
            )}

            {/* Clickable Service Type pill */}
            <div className="relative">
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                data-testid="service-type-pill"
                onClick={() => setShowTypeMenu((v) => !v)}
                className="rounded-full border border-border-subtle bg-background-secondary/70 px-2 py-[1px] text-[10px] font-medium text-text-secondary hover:border-border-strong hover:text-text-primary"
              >
                {summary.serviceType ? summary.serviceType : '+ Service type'}
              </button>
              {showTypeMenu && (
                <div className="absolute left-0 top-full z-30 mt-1 flex w-40 flex-col rounded-md border border-border-subtle bg-background-elevated p-1 shadow-lg">
                  {SERVICE_TYPE_PRESETS.map((preset) => (
                    // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setShowTypeMenu(false)
                        void onUpdateMetadata({ serviceType: preset })
                      }}
                      className="rounded px-2 py-1 text-left text-[11px] text-text-primary hover:bg-background-secondary"
                    >
                      {preset}
                    </button>
                  ))}
                  {summary.serviceType && (
                    // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                    <button
                      type="button"
                      onClick={() => {
                        setShowTypeMenu(false)
                        void onUpdateMetadata({ serviceType: null })
                      }}
                      className="mt-0.5 rounded border-t border-border-subtle px-2 py-1 text-left text-[10px] text-text-muted hover:bg-background-secondary"
                    >
                      Clear type
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Editable service tags */}
            {(summary.tags ?? []).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-background-secondary/70 px-2 py-[1px] text-[10px] font-medium text-text-secondary"
              >
                <span>{tag}</span>
                {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() => void removeTag(tag)}
                  className="text-text-muted hover:text-action-danger"
                >
                  ×
                </button>
              </span>
            ))}
            {addingTag ? (
              <Input
                value={tagDraft}
                maxLength={40}
                autoFocus
                placeholder="Tag name…"
                aria-label="New service tag"
                onChange={(e) => setTagDraft(e.target.value)}
                onBlur={() => void commitAddTag()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void commitAddTag()
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setTagDraft('')
                    setAddingTag(false)
                  }
                }}
                className="h-5 w-28 text-[10px]"
              />
            ) : (
              // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
              <button
                type="button"
                data-testid="service-add-tag-pill"
                onClick={() => setAddingTag(true)}
                className="rounded-full border border-dashed border-border-subtle px-2 py-[1px] text-[10px] font-medium text-text-muted hover:border-border-strong hover:text-text-primary"
              >
                + Tag
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Right actions: Copy Recap, Export ▾, ••• overflow, Right pane toggle */}
      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1.5">
        <Button
          type="button"
          variant="primary"
          size="xs"
          data-testid="copy-recap-button"
          disabled={!canExportReview(summary) || previewing}
          onClick={() => {
            onReviewExport('recap')
          }}
          className="gap-1.5"
        >
          <Copy size={13} />
          <span>
            {summary.trimStartMs != null || summary.trimEndMs != null
              ? 'Copy range recap'
              : 'Copy Recap'}
          </span>
        </Button>

        {/* Export dropdown */}
        <div className="relative">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            ref={exportTrigger}
            aria-expanded={showExportMenu}
            data-testid="service-export-menu-trigger"
            disabled={!canExportReview(summary) || previewing}
            title={
              previewing
                ? 'Apply or cancel the trim before exporting'
                : !canExportReview(summary)
                  ? 'Export is disabled for this archive'
                  : undefined
            }
            onClick={() => {
              setShowExportMenu((v) => !v)
              setShowMoreMenu(false)
            }}
            className="gap-1"
          >
            <Export size={13} />
            <span>Export</span>
            <CaretDown size={11} />
          </Button>
          {showExportMenu && canExportReview(summary) && !previewing && (
            <div
              className="absolute right-0 top-full z-30 mt-1 flex max-h-[55vh] w-60 flex-col overflow-y-auto [&>*]:shrink-0 rounded-md border border-border-subtle bg-background-elevated p-1 shadow-lg"
              ref={menuRef}
              data-testid="service-export-menu"
            >
              <span className="px-2.5 py-1 text-[11px] text-text-muted">Selected range</span>
              {reviewExports.map(([format, label]) => {
                const requiresSlm =
                  format === 'guide-pdf' || format === 'guide-md' || format === 'chapters'
                const slmBlocked = requiresSlm && !slmConnected
                return (
                  <Button
                    key={format}
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={slmBlocked}
                    title={
                      slmBlocked
                        ? 'Requires a connected local AI model (Settings → AI & Intelligence)'
                        : undefined
                    }
                    className="justify-start"
                    onClick={() => {
                      exportTrigger.current?.focus()
                      setShowExportMenu(false)
                      onReviewExport(format)
                    }}
                  >
                    {label}
                  </Button>
                )
              })}
              <span className="mt-1 border-t border-border-subtle px-2.5 py-1 text-[11px] text-text-muted">
                Full service
              </span>
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                disabled={!hasSongs}
                onClick={() => {
                  exportTrigger.current?.focus()
                  setShowExportMenu(false)
                  onReviewExport('songs')
                }}
                className="rounded px-2.5 py-1.5 text-left text-[11px] text-text-primary hover:bg-background-secondary disabled:opacity-50"
              >
                Song Report (CSV)
              </button>
              <div className="my-1 border-t border-border-subtle" />
              <span className="px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-text-muted">
                Advanced
              </span>
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                disabled={!hasTranscript}
                onClick={() => {
                  exportTrigger.current?.focus()
                  setShowExportMenu(false)
                  onReviewExport('raw-md')
                }}
                className="rounded px-2.5 py-1.5 text-left text-[11px] text-text-primary hover:bg-background-secondary disabled:opacity-50"
              >
                Raw Transcript (Markdown)
              </button>
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                disabled={!hasTranscript}
                onClick={() => {
                  exportTrigger.current?.focus()
                  setShowExportMenu(false)
                  onReviewExport('raw-json')
                }}
                className="rounded px-2.5 py-1.5 text-left text-[11px] text-text-primary hover:bg-background-secondary disabled:opacity-50"
              >
                Raw Transcript (JSON)
              </button>
            </div>
          )}
        </div>

        {/* ••• Overflow menu */}
        <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="More actions"
            data-testid="service-more-menu-trigger"
            onClick={() => {
              setShowMoreMenu((v) => !v)
              setShowExportMenu(false)
            }}
          >
            <DotsThree size={16} weight="bold" />
          </Button>
          {showMoreMenu && (
            <div
              className="absolute right-0 top-full z-30 mt-1 flex w-48 flex-col rounded-md border border-border-subtle bg-background-elevated p-1 shadow-lg"
              data-testid="service-more-menu"
            >
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false)
                  setEditingTitle(true)
                }}
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-[11px] text-text-primary hover:bg-background-secondary"
              >
                <PencilSimple size={13} />
                <span>Rename</span>
              </button>
              {onOpenLearnedPatterns && (
                // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                <button
                  type="button"
                  data-testid="service-learned-patterns-menu-item"
                  onClick={() => {
                    setShowMoreMenu(false)
                    onOpenLearnedPatterns()
                  }}
                  className="flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-[11px] text-text-primary hover:bg-background-secondary"
                >
                  <Sparkle size={13} />
                  <span>Learned Patterns</span>
                </button>
              )}
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false)
                  onRefresh()
                }}
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-[11px] text-text-primary hover:bg-background-secondary"
              >
                <ArrowClockwise size={13} />
                <span>Refresh</span>
              </button>
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false)
                  onDelete()
                }}
                className="flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-[11px] text-action-danger hover:bg-action-danger/10"
              >
                <Trash size={13} />
                <span>Delete service</span>
              </button>
              <div className="my-1 border-t border-border-subtle" />
              <span className="px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-text-muted">
                Advanced
              </span>
              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false)
                  onReindex()
                }}
                className="rounded px-2.5 py-1.5 text-left text-[11px] text-text-secondary hover:bg-background-secondary hover:text-text-primary"
              >
                Reindex search
              </button>
            </div>
          )}
        </div>

        {!compact && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label={rightCollapsed ? 'Show inspector' : 'Hide inspector'}
            title={rightCollapsed ? 'Show inspector' : 'Hide inspector'}
            data-testid="archive-toggle-right"
            onClick={onToggleRight}
          >
            <SidebarSimple size={15} className="scale-x-[-1]" />
          </Button>
        )}
      </div>
    </header>
  )
}
