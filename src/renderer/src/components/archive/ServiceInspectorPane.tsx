import { ReviewStamp } from './ReviewStamp'
import type { ReviewClock } from '../../../../shared/serviceReview/dualClock'
import React, { useMemo, useRef, useState } from 'react'
import {
  ArrowClockwise,
  BookmarkSimple,
  CaretDown,
  CaretRight,
  Check,
  Copy,
  Sparkle,
  Trash
} from '@phosphor-icons/react'
import { Button, Input, Textarea, useToast } from '../ui'
import type { TranscriptSegment } from '../../../../shared/serviceTranscript'
import {
  collapseConsecutiveVerses,
  filterLiveLog,
  formatScriptureList,
  getAvailableContentTypes,
  type LiveLogContentType,
  type LiveLogItem,
  type LiveLogStatus
} from '../../../../shared/serviceReview/liveLog'
import { copyPlainText } from '../../studio'
import type { SlmSeriesSuggestion } from '../../../../shared/serviceReview/slmReview'

export type InspectorTabId = 'live_log' | 'summary' | 'markers'

export interface ServiceInspectorPaneProps {
  clock?: ReviewClock
  canSeekAudio: boolean
  liveLogItems: readonly LiveLogItem[]
  hasAgenda: boolean
  slmConnected: boolean
  summaryText: string
  summaryBusy: boolean
  suggestedTags?: readonly string[]
  suggestedSeries?: SlmSeriesSuggestion | null
  existingTags?: readonly string[]
  onApplySuggestedSeries?: (seriesName: string) => Promise<void>
  onApplySuggestedTags?: (tags: string[]) => Promise<void>
  onDismissSuggestions?: () => void
  highlightedSegments: readonly TranscriptSegment[]
  markerNotes: Readonly<Record<string, string>>
  onJumpToMs: (ms: number, segmentId?: string) => void
  onSaveSummaryText: (text: string) => Promise<void>
  onRegenerateSummary: () => Promise<void>
  onOpenAiSettings: () => void
  onUpdateMarkerNote: (segmentId: string, note: string) => void
  onRemoveMarker: (segmentId: string) => void
}

const STATUS_LABELS: Record<LiveLogStatus, string> = {
  all: 'All',
  displayed: 'Displayed',
  missed: 'Missed',
  unused: 'Unused'
}

const STATUS_TITLES: Partial<Record<LiveLogStatus, string>> = {
  displayed: 'Items projected live to the audience screen',
  missed: 'Scriptures spoken in the transcript, never shown on screen',
  unused: 'Planned agenda items that were skipped'
}

const TYPE_LABELS: Record<LiveLogContentType, string> = {
  all: 'All',
  scriptures: 'Scriptures',
  songs: 'Songs',
  slides_media: 'Slides & Media'
}

export function ServiceInspectorPane({
  clock,
  canSeekAudio,
  liveLogItems,
  hasAgenda,
  slmConnected,
  summaryText,
  summaryBusy,
  suggestedTags,
  suggestedSeries,
  existingTags,
  onApplySuggestedSeries,
  onApplySuggestedTags,
  onDismissSuggestions,
  highlightedSegments,
  markerNotes,
  onJumpToMs,
  onSaveSummaryText,
  onRegenerateSummary,
  onOpenAiSettings,
  onUpdateMarkerNote,
  onRemoveMarker
}: ServiceInspectorPaneProps): React.ReactElement {
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<InspectorTabId>('live_log')
  const [status, setStatus] = useState<LiveLogStatus>('displayed')
  const [contentType, setContentType] = useState<LiveLogContentType>('all')
  const [impromptuOnly, setImpromptuOnly] = useState(false)
  const [showImpromptuBadges, setShowImpromptuBadges] = useState(false)
  const [expandedRanges, setExpandedRanges] = useState<Set<string>>(new Set())
  const [draftSummary, setDraftSummary] = useState(summaryText)
  const [summaryDirty, setSummaryDirty] = useState(false)
  const [scripturesCopied, setScripturesCopied] = useState(false)
  const [summaryCopied, setSummaryCopied] = useState(false)
  const [copiedMarkerId, setCopiedMarkerId] = useState<string | null>(null)
  const copyTimersRef = useRef<ReturnType<typeof setTimeout>[]>([])

  React.useEffect(() => {
    const timers = copyTimersRef.current
    return () => {
      for (const t of timers) clearTimeout(t)
    }
  }, [])

  const [prevSummaryText, setPrevSummaryText] = useState(summaryText)
  if (prevSummaryText !== summaryText) {
    setPrevSummaryText(summaryText)
    setDraftSummary(summaryText)
    setSummaryDirty(false)
  }

  const collapsed = useMemo(() => collapseConsecutiveVerses(liveLogItems), [liveLogItems])
  const availableTypes = useMemo(
    () => getAvailableContentTypes(liveLogItems, status),
    [liveLogItems, status]
  )
  const hasImpromptu = useMemo(
    () => hasAgenda && liveLogItems.some((i) => i.status === 'displayed' && i.impromptu),
    [hasAgenda, liveLogItems]
  )
  const filteredEntries = useMemo(
    () =>
      filterLiveLog(collapsed, {
        status,
        contentType: availableTypes.includes(contentType as Exclude<LiveLogContentType, 'all'>)
          ? contentType
          : 'all',
        impromptuOnly: status === 'displayed' && hasImpromptu ? impromptuOnly : false
      }),
    [collapsed, status, availableTypes, contentType, hasImpromptu, impromptuOnly]
  )

  const displayedItems = useMemo(
    () => liveLogItems.filter((i) => i.status === 'displayed'),
    [liveLogItems]
  )
  const displayedCount = displayedItems.length
  const missedCount = liveLogItems.filter((i) => i.status === 'missed').length
  const unusedCount = liveLogItems.filter((i) => i.status === 'unused').length

  const toggleRange = (id: string): void => {
    setExpandedRanges((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const copyScriptures = async (): Promise<void> => {
    const text = formatScriptureList(filteredEntries)
    if (!text) {
      toast('No scriptures in the current view', 'info')
      return
    }
    try {
      await copyPlainText(text)
      setScripturesCopied(true)
      const t = setTimeout(() => setScripturesCopied(false), 1500)
      copyTimersRef.current.push(t)
      toast('Scripture list copied', 'success')
    } catch {
      toast('Could not copy scripture list', 'warning')
    }
  }

  return (
    <aside
      className="flex h-full min-h-0 flex-col border-l border-border-subtle bg-background-elevated/30"
      data-testid="service-inspector-pane"
    >
      {/* High-contrast segmented inspector tabs */}
      <div
        role="tablist"
        aria-label="Service inspector"
        className="flex shrink-0 items-center gap-1 border-b border-border-subtle bg-background-primary p-1.5"
      >
        {(
          [
            { id: 'live_log', label: 'Live Log' },
            { id: 'summary', label: 'Summary' },
            {
              id: 'markers',
              label:
                highlightedSegments.length > 0
                  ? `Markers (${highlightedSegments.length})`
                  : 'Markers'
            }
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id
          return (
            // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`inspector-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'flex-1 rounded-md px-3 py-1.5 text-[12px] transition-colors',
                isActive
                  ? 'bg-background-secondary font-semibold text-text-primary shadow-sm'
                  : 'font-medium text-text-muted hover:bg-background-elevated/60 hover:text-text-secondary'
              ].join(' ')}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* TAB 1: Live Log */}
      {activeTab === 'live_log' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-col gap-2 border-b border-border-subtle px-sm py-2">
            {/* 4 core status pills: All / Displayed / Missed / Unused */}
            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'displayed', 'missed', 'unused'] as const).map((s) => {
                const count =
                  s === 'all'
                    ? liveLogItems.length
                    : s === 'displayed'
                      ? displayedCount
                      : s === 'missed'
                        ? missedCount
                        : unusedCount
                const active = status === s
                return (
                  // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                  <button
                    key={s}
                    type="button"
                    title={STATUS_TITLES[s]}
                    data-testid={`live-log-status-${s}`}
                    onClick={() => {
                      setStatus(s)
                      setContentType('all')
                      setImpromptuOnly(false)
                    }}
                    className={[
                      'rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                      active
                        ? 'bg-action-primary text-white'
                        : 'bg-background-secondary text-text-secondary hover:text-text-primary'
                    ].join(' ')}
                  >
                    {STATUS_LABELS[s]}
                    {count > 0 && s !== 'all' ? ` (${count})` : ''}
                  </button>
                )
              })}
            </div>

            {/* Dynamic content-type pills + conditional Impromptu + Copy Scripture List */}
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex flex-wrap items-center gap-1">
                {availableTypes.length > 1 &&
                  (['all', ...availableTypes] as LiveLogContentType[]).map((t) => (
                    // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                    <button
                      key={t}
                      type="button"
                      onClick={() => setContentType(t)}
                      className={[
                        'rounded border px-2 py-[1px] text-[10px] font-medium transition-colors',
                        contentType === t
                          ? 'border-action-primary bg-action-primary/10 text-text-primary'
                          : 'border-border-subtle text-text-muted hover:text-text-secondary'
                      ].join(' ')}
                    >
                      {TYPE_LABELS[t]}
                    </button>
                  ))}
                {(status === 'displayed' || status === 'all') && hasImpromptu && (
                  // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                  <button
                    type="button"
                    data-testid="live-log-toggle-impromptu"
                    title="Show or hide Impromptu badges on off-plan items"
                    onClick={() => setShowImpromptuBadges((v) => !v)}
                    className={[
                      'rounded border px-2 py-[1px] text-[10px] font-medium transition-colors',
                      showImpromptuBadges
                        ? 'border-amber-500 bg-amber-500/15 text-amber-700'
                        : 'border-border-subtle text-text-muted hover:text-text-secondary'
                    ].join(' ')}
                  >
                    {showImpromptuBadges ? 'Hide Impromptu' : 'Show Impromptu'}
                  </button>
                )}
              </div>

              {filteredEntries.some((e) => e.contentType === 'scriptures') && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  data-testid="copy-scripture-list-btn"
                  onClick={() => void copyScriptures()}
                  className="gap-1 text-[10px]"
                >
                  {scripturesCopied ? <Check size={11} /> : <Copy size={11} />}
                  <span>{scripturesCopied ? 'Scriptures copied' : 'Copy Scriptures'}</span>
                </Button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-sm py-2">
            {filteredEntries.length === 0 ? (
              <p className="py-lg text-center text-[11px] text-text-muted">
                {status === 'displayed'
                  ? 'No items were displayed in this service.'
                  : status === 'missed'
                    ? 'No unshown scripture mentions found.'
                    : status === 'unused'
                      ? 'No unused agenda items.'
                      : 'No logged items for this service.'}
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {filteredEntries.map((entry) => {
                  const isRange = entry.members.length > 1
                  const isExpanded = expandedRanges.has(entry.id)
                  const ts =
                    entry.startMs != null ? (
                      <ReviewStamp clock={clock} us={entry.startMs * 1000} />
                    ) : null
                  return (
                    <li
                      key={entry.id}
                      className="rounded-md border border-border-subtle/70 bg-background-primary/60"
                    >
                      <div className="flex items-center gap-2 px-2 py-1.5">
                        {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
                        <button
                          type="button"
                          onClick={() => {
                            if (entry.startMs != null) onJumpToMs(entry.startMs)
                          }}
                          disabled={!canSeekAudio || entry.startMs == null}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default"
                        >
                          {ts && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-action-primary">
                              {ts}
                            </span>
                          )}
                          <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-text-primary">
                            {entry.title}
                          </span>
                        </button>
                        {showImpromptuBadges && entry.impromptu && (
                          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-[1px] text-[9px] font-medium text-amber-700">
                            Impromptu
                          </span>
                        )}
                        {entry.status === 'missed' && (
                          <span className="shrink-0 rounded bg-background-secondary px-1.5 py-[1px] text-[9px] font-medium text-text-muted">
                            Missed
                          </span>
                        )}
                        {isRange && (
                          // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                          <button
                            type="button"
                            aria-label={isExpanded ? 'Collapse verses' : 'Expand verses'}
                            onClick={() => toggleRange(entry.id)}
                            className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] text-text-muted hover:bg-background-secondary hover:text-text-primary"
                          >
                            <span>{entry.members.length}×</span>
                            {isExpanded ? <CaretDown size={11} /> : <CaretRight size={11} />}
                          </button>
                        )}
                      </div>
                      {isRange && isExpanded && (
                        <ul className="border-t border-border-subtle/60 px-3 py-1">
                          {entry.members.map((m) => (
                            <li key={m.id}>
                              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
                              <button
                                type="button"
                                onClick={() => {
                                  if (m.startMs != null) onJumpToMs(m.startMs)
                                }}
                                disabled={!canSeekAudio || m.startMs == null}
                                className="flex w-full items-center gap-2 py-0.5 text-left text-[11px] text-text-secondary hover:text-text-primary"
                              >
                                <span className="font-mono text-[10px] tabular-nums text-text-muted">
                                  {m.startMs != null ? (
                                    <ReviewStamp clock={clock} us={m.startMs * 1000} />
                                  ) : (
                                    '—'
                                  )}
                                </span>
                                <span className="truncate">{m.title}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Summary (strict SLM gate — no fake fallback!) */}
      {activeTab === 'summary' && (
        <div className="flex min-h-0 flex-1 flex-col p-sm">
          {!slmConnected && !summaryText.trim() ? (
            <div
              className="flex flex-1 flex-col items-center justify-center gap-2.5 p-md text-center"
              data-testid="summary-slm-required"
            >
              <Sparkle size={22} className="text-text-muted" />
              <p className="text-[12px] font-semibold text-text-primary">Local AI model required</p>
              <p className="max-w-[260px] text-[11px] leading-relaxed text-text-muted">
                Connect a local SLM in Settings to generate a service summary, key points, and next
                steps.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                data-testid="summary-open-ai-settings"
                onClick={onOpenAiSettings}
              >
                Open AI Settings
              </Button>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-text-secondary">
                  Service Summary & Takeaways
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={!draftSummary.trim()}
                    onClick={() => {
                      void copyPlainText(draftSummary).then(
                        () => {
                          setSummaryCopied(true)
                          copyTimersRef.current.push(
                            setTimeout(() => setSummaryCopied(false), 1500)
                          )
                          toast('Summary copied', 'success')
                        },
                        () => toast('Could not copy summary', 'warning')
                      )
                    }}
                    className="gap-1 text-[10px]"
                  >
                    {summaryCopied ? <Check size={12} /> : <Copy size={12} />}
                    <span>{summaryCopied ? 'Copied' : 'Copy'}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    disabled={summaryBusy || !slmConnected}
                    title={
                      slmConnected
                        ? draftSummary.trim()
                          ? 'Regenerate summary'
                          : 'Generate summary'
                        : 'Connect a local AI model in Settings → AI & intelligence'
                    }
                    onClick={() => void onRegenerateSummary()}
                    className="gap-1 text-[10px]"
                  >
                    {draftSummary.trim() ? <ArrowClockwise size={12} /> : <Sparkle size={12} />}
                    <span>
                      {summaryBusy
                        ? 'Generating…'
                        : draftSummary.trim()
                          ? 'Regenerate'
                          : 'Generate'}
                    </span>
                  </Button>
                </div>
              </div>
              <Textarea
                value={draftSummary}
                onChange={(e) => {
                  setDraftSummary(e.target.value)
                  setSummaryDirty(true)
                }}
                onBlur={() => {
                  if (summaryDirty) {
                    setSummaryDirty(false)
                    void onSaveSummaryText(draftSummary)
                  }
                }}
                placeholder="Click Generate to draft a summary from the service transcript…"
                className="min-h-0 flex-1 resize-none rounded-md border border-border-subtle bg-background-primary p-sm text-[12px] leading-relaxed text-text-primary focus:outline-none focus:ring-1 focus:ring-action-primary"
              />
              {(suggestedSeries || (suggestedTags && suggestedTags.length > 0)) && (
                <div
                  className="flex flex-col gap-1.5 rounded-md border border-border-subtle bg-background-elevated/60 p-2 text-[10px]"
                  data-testid="slm-metadata-suggestions"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text-secondary">Suggested metadata</span>
                    {onDismissSuggestions && (
                      // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                      <button
                        type="button"
                        onClick={onDismissSuggestions}
                        className="text-[10px] text-text-muted hover:text-text-primary"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                  {suggestedSeries && onApplySuggestedSeries && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="min-w-0 flex-1">
                        <span className="font-medium text-text-primary">
                          {suggestedSeries.isNew ? 'New series: ' : 'Series: '}
                          {suggestedSeries.name}
                        </span>
                        {suggestedSeries.reason && (
                          <p className="truncate text-[9.5px] text-text-muted">
                            {suggestedSeries.reason}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => void onApplySuggestedSeries(suggestedSeries.name)}
                        className="h-5 px-2 text-[9.5px]"
                      >
                        {suggestedSeries.isNew ? 'Create & apply' : 'Apply'}
                      </Button>
                    </div>
                  )}
                  {suggestedTags && suggestedTags.length > 0 && onApplySuggestedTags && (
                    <div className="flex flex-wrap items-center gap-1">
                      {suggestedTags.map((tag) => {
                        const already = (existingTags ?? []).some(
                          (t) => t.toLowerCase() === tag.toLowerCase()
                        )
                        return (
                          <span
                            key={tag}
                            className={`rounded-full border px-1.5 py-[1px] text-[9.5px] ${
                              already
                                ? 'border-border-subtle text-text-muted'
                                : 'border-action-primary/40 bg-action-primary/10 text-text-primary'
                            }`}
                          >
                            {tag}
                          </span>
                        )
                      })}
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => void onApplySuggestedTags([...suggestedTags])}
                        className="ml-auto h-5 px-2 text-[9.5px]"
                      >
                        Apply tags
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Markers */}
      {activeTab === 'markers' && (
        <div className="min-h-0 flex-1 overflow-y-auto px-sm py-2">
          {highlightedSegments.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-xl text-center">
              <BookmarkSimple size={20} className="text-text-muted" />
              <p className="text-[11px] font-medium text-text-secondary">No markers yet</p>
              <p className="max-w-[220px] text-[10px] text-text-muted">
                Hover any transcript line and click the bookmark icon to save quotes or clip moments
                here.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {highlightedSegments.map((seg) => {
                const ms = Math.round((seg.startServiceUs ?? 0) / 1000)
                const ts = <ReviewStamp clock={clock} us={seg.startServiceUs} />
                const note = markerNotes[seg.id] ?? ''
                return (
                  <li
                    key={seg.id}
                    className="flex flex-col gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 p-2"
                    data-testid="marker-item"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
                      <button
                        type="button"
                        onClick={() => onJumpToMs(ms, seg.id)}
                        className="font-mono text-[10px] font-semibold tabular-nums text-action-primary hover:underline"
                      >
                        {ts}
                      </button>
                      <div className="flex items-center gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label="Copy highlight"
                          onClick={() => {
                            void copyPlainText(seg.text).then(
                              () => {
                                setCopiedMarkerId(seg.id)
                                copyTimersRef.current.push(
                                  setTimeout(
                                    () => setCopiedMarkerId((p) => (p === seg.id ? null : p)),
                                    1500
                                  )
                                )
                                toast('Copied highlight', 'success')
                              },
                              () => toast('Could not copy highlight', 'warning')
                            )
                          }}
                          className="h-5 w-5 p-0"
                        >
                          {copiedMarkerId === seg.id ? <Check size={11} /> : <Copy size={11} />}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label="Remove marker"
                          onClick={() => onRemoveMarker(seg.id)}
                          className="h-5 w-5 p-0 text-text-muted hover:text-action-danger"
                        >
                          <Trash size={11} />
                        </Button>
                      </div>
                    </div>
                    <p className="line-clamp-3 text-[11.5px] leading-snug text-text-primary">
                      {seg.text}
                    </p>
                    <Input
                      value={note}
                      placeholder="Add a short note (e.g. Clip for Reels)…"
                      aria-label="Marker note"
                      onChange={(e) => onUpdateMarkerNote(seg.id, e.target.value)}
                      className="h-6 bg-background-primary text-[10px]"
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </aside>
  )
}
