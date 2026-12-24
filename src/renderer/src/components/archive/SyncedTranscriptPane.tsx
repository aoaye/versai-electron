import { ReviewStamp } from './ReviewStamp'
import type { ReviewClock } from '../../../../shared/serviceReview/dualClock'
import { CleanupControl } from './TranscriptCleanup'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { BookmarkSimple, Check, Copy, PencilSimple, Scissors, X } from '@phosphor-icons/react'
import { Button, Input, SearchInput, Textarea, useToast } from '../ui'
import type { TranscriptSegment } from '../../../../shared/serviceTranscript'
import { formatElapsedMs } from '../../../../shared/timeFormat'
import {
  isIndividualVoice,
  GROUP_COLOUR,
  segmentSpeakerLabel,
  type SpeakerDisplay
} from '../serviceReview/speakerDisplay'
import type { VoiceSplitContext } from './VoiceSplitReview'
import { SpeakersPopover, type SpeakersPopoverProps } from './SpeakersPopover'
import { copyPlainText } from '../../studio'
import { replaceWordInText } from '../../../../shared/serviceReview/wordCorrection'

export interface SyncedTranscriptPaneProps {
  rangeEmpty?: boolean
  clock?: ReviewClock
  cleanupSource?: { serviceRunId: string; id: string }
  refreshTranscript?: () => void
  segments: readonly TranscriptSegment[]
  hasAudio: boolean
  activeTimeSec: number
  highlightedIds: readonly string[]
  speakers: SpeakerDisplay
  voiceSplit?: VoiceSplitContext
  detectingSpeakers?: boolean
  transcribing: boolean
  transcribeMessage?: string | null
  onTranscribeRecording: () => void
  onCancelTranscribe: () => void
  onSeekSegment: (segment: TranscriptSegment) => void
  onToggleHighlight: (segmentId: string) => void
  onUpdateSegmentText: (segmentId: string, text: string) => Promise<boolean>
  onReplaceWordInService: (wrongWord: string, correctWord: string) => Promise<boolean>
  onRememberHotword: (wrongWord: string, correctWord: string) => Promise<void>
  onReviewIdentity?: SpeakersPopoverProps['onReviewIdentity']
  onMergeClusters: (sourceClusterId: string, targetClusterId: string) => Promise<void>
  onSplitSpeakerFromTurn: (turnId: string) => Promise<void>
  /** Optional segment ID to scroll & pulse when jumping from Live Log / Markers. */
  jumpSegmentId?: string | null
  jumpRequestId?: number
}

interface WordPopoverState {
  wrongWord: string
  replacement: string
  replaceAll: boolean
  rememberFuture: boolean
  segmentId: string
}

export function SyncedTranscriptPane({
  rangeEmpty,
  clock,
  segments: original,
  cleanupSource,
  refreshTranscript,
  hasAudio,
  activeTimeSec,
  highlightedIds,
  speakers,
  voiceSplit,
  detectingSpeakers,
  transcribing,
  transcribeMessage,
  onTranscribeRecording,
  onCancelTranscribe,
  onSeekSegment,
  onToggleHighlight,
  onUpdateSegmentText,
  onReplaceWordInService,
  onRememberHotword,
  onReviewIdentity,
  onMergeClusters,
  onSplitSpeakerFromTurn,
  jumpSegmentId,
  jumpRequestId
}: SyncedTranscriptPaneProps): React.ReactElement {
  const { toast } = useToast()
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [wordPopover, setWordPopover] = useState<WordPopoverState | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [showCopy, setShowCopy] = useState(false)
  const hasCopy = useMemo(
    () => !!cleanupSource && original.some((s) => s.cleanedText != null),
    [original, cleanupSource]
  )
  const cleaned = showCopy && hasCopy && !editingId && !wordPopover
  const segments = useMemo(
    () => (cleaned ? original.map((s) => ({ ...s, text: s.cleanedText ?? s.text })) : original),
    [original, cleaned]
  )
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [clickedSegmentId, setClickedSegmentId] = useState<string | null>(null)
  const userScrolledAtRef = useRef<number>(0)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
    }
  }, [])

  const voices = useMemo(() => speakers.clusters.filter(isIndividualVoice), [speakers.clusters])
  const voiceIds = useMemo(() => new Set(voices.map((c) => c.id)), [voices])
  const highlightSet = useMemo(() => new Set(highlightedIds), [highlightedIds])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return segments
    return segments.filter((s) => s.text.toLowerCase().includes(q))
  }, [segments, query])

  const activeSegmentId = useMemo(() => {
    if (clickedSegmentId && segments.some((s) => s.id === clickedSegmentId)) {
      const clicked = segments.find((s) => s.id === clickedSegmentId)
      if (clicked && hasAudio) {
        const activeUs = activeTimeSec * 1_000_000
        const start = (clicked.startServiceUs ?? 0) - 250_000
        const end = (clicked.endServiceUs ?? Number.MAX_SAFE_INTEGER) + 250_000
        if (activeUs >= start && activeUs <= end) return clicked.id
      } else if (clicked && !hasAudio) {
        return clicked.id
      }
    }
    if (!hasAudio || activeTimeSec <= 0) return null
    const activeUs = activeTimeSec * 1_000_000
    const SEEK_TOLERANCE_US = 250_000
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const s = segments[i]!
      const start = (s.startServiceUs ?? 0) - SEEK_TOLERANCE_US
      if (activeUs >= start) return s.id
    }
    return segments[0]?.id ?? null
  }, [segments, activeTimeSec, hasAudio, clickedSegmentId])

  // Gentle auto-scroll during playback (pauses for 4s after manual scroll)
  useEffect(() => {
    if (!activeSegmentId) return
    if (Date.now() - userScrolledAtRef.current < 4000) return
    const node = rowRefs.current.get(activeSegmentId)
    node?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [activeSegmentId])

  // Reset a conflicting search before React commits the jump's target row.
  const [lastJumpRequest, setLastJumpRequest] = useState(jumpRequestId)
  if (lastJumpRequest !== jumpRequestId) {
    setLastJumpRequest(jumpRequestId)
    if (jumpSegmentId && query && !filtered.some((segment) => segment.id === jumpSegmentId)) {
      setQuery('')
    }
  }

  useEffect(() => {
    if (!jumpSegmentId) return
    const node = rowRefs.current.get(jumpSegmentId)
    node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [jumpSegmentId, jumpRequestId])

  const handleCopy = async (seg: TranscriptSegment): Promise<void> => {
    try {
      await copyPlainText(seg.text)
      setCopiedId(seg.id)
      toast('Copied quote to clipboard', 'success')
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = setTimeout(
        () => setCopiedId((prev) => (prev === seg.id ? null : prev)),
        1500
      )
    } catch {
      toast('Could not copy to clipboard', 'warning')
    }
  }

  const handleDoubleClickText = (seg: TranscriptSegment): void => {
    const selected = window.getSelection()?.toString().trim() ?? ''
    if (!selected || selected.length > 64) return
    setWordPopover({
      wrongWord: selected,
      replacement: selected,
      replaceAll: true,
      rememberFuture: true,
      segmentId: seg.id
    })
  }

  const applyWordCorrection = async (): Promise<void> => {
    if (!wordPopover) return
    const { wrongWord, replacement, replaceAll, rememberFuture, segmentId } = wordPopover
    const clean = replacement.trim()
    if (!clean) return
    try {
      let ok = true
      if (replaceAll) {
        ok = await onReplaceWordInService(wrongWord, clean)
      } else {
        const seg = original.find((s) => s.id === segmentId)
        if (seg) {
          const { nextText } = replaceWordInText(seg.text, wrongWord, clean)
          if (nextText !== seg.text) ok = await onUpdateSegmentText(seg.id, nextText)
        }
      }
      if (!ok) return
      if (rememberFuture) {
        await onRememberHotword(wrongWord, clean)
      }
      toast(
        rememberFuture
          ? `Updated "${wrongWord}" → "${clean}" and saved for future services`
          : `Updated "${wrongWord}" → "${clean}"`,
        'success'
      )
      setWordPopover(null)
    } catch {
      toast('Could not save spelling fix', 'warning')
    }
  }

  const speakerMenu = (
    <SpeakersPopover
      key={voiceSplit?.diarizationRunId}
      voiceSplit={voiceSplit}
      turns={speakers.turns}
      hasTranscript={segments.length > 0}
      clusters={voices}
      hasGroup={speakers.hasGroup}
      clusterDisplayNames={speakers.names}
      labels={speakers.labels}
      identities={speakers.identities}
      onReviewIdentity={onReviewIdentity}
      onMergeClusters={onMergeClusters}
    />
  )

  // Empty state when no transcript exists (hides Find in transcript!)
  if (rangeEmpty)
    return (
      <p className="p-md text-xs text-text-secondary">
        No transcript starts in this range. Edit the trim or reset it to see the full transcript.
      </p>
    )
  if (segments.length === 0) {
    return (
      <>
        {hasAudio && voices.length > 0 && (
          <div className="flex shrink-0 justify-end px-md py-2">{speakerMenu}</div>
        )}
        <div
          className="flex min-h-0 flex-1 flex-col items-center justify-[safe_center] gap-3 overflow-y-auto p-md text-center"
          data-testid="transcript-empty-state"
        >
          <p className="text-[13px] font-medium text-text-primary">
            No transcript saved for this service.
          </p>
          <p className="max-w-sm text-[11px] text-text-muted">
            {hasAudio
              ? 'An audio recording is available. You can transcribe it locally to read, search, and export quotes.'
              : 'Enable recording or local transcript retention in Settings to capture future services.'}
          </p>
          {hasAudio && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={transcribing || detectingSpeakers}
                data-testid="transcribe-recording-button"
                onClick={onTranscribeRecording}
              >
                {transcribing ? 'Transcribing…' : 'Transcribe Recording'}
              </Button>
              {transcribing && (
                <Button type="button" variant="ghost" size="sm" onClick={onCancelTranscribe}>
                  Cancel
                </Button>
              )}
            </div>
          )}
          {transcribeMessage && (
            <p className="text-[11px] text-text-secondary">{transcribeMessage}</p>
          )}
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Compact transcript toolbar: Find in transcript + Speakers (N) popover */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-md py-2">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Find in transcript…"
          aria-label="Find in transcript"
          data-testid="transcript-search-input"
          containerClassName="max-w-xs flex-1"
        />
        <div className="flex items-center gap-2">
          {query.trim() && (
            <span className="text-[10px] text-text-muted">
              {filtered.length} of {segments.length}
            </span>
          )}
          {speakerMenu}
        </div>
      </div>

      {cleanupSource && (
        <div className="flex flex-wrap shrink-0 items-center gap-2 border-b border-border-subtle px-md py-1 text-xs text-text-secondary">
          {hasCopy && (
            <div className="flex gap-1" role="group" aria-label="Transcript version">
              <Button
                type="button"
                size="xs"
                variant={!cleaned ? 'primary' : 'ghost'}
                aria-pressed={!cleaned}
                onClick={() => setShowCopy(false)}
              >
                Original
              </Button>
              <Button
                type="button"
                size="xs"
                variant={cleaned ? 'primary' : 'ghost'}
                disabled={!!(editingId || wordPopover)}
                aria-pressed={cleaned}
                onClick={() => setShowCopy(true)}
              >
                Cleaned
              </Button>
            </div>
          )}
          <CleanupControl
            source={cleanupSource}
            onRunning={setCleaning}
            disabled={!!(editingId || wordPopover || transcribing || detectingSpeakers)}
            hasCopy={hasCopy}
            refresh={() => {
              setShowCopy(true)
              refreshTranscript?.()
            }}
          />
          <span>
            {cleaned
              ? 'Read-only · Exports use the original.'
              : 'Cleanup saves a separate local copy.'}
          </span>
        </div>
      )}

      {/* Inline word correction popover banner */}
      {wordPopover && (
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-action-primary/30 bg-action-primary/5 px-md py-2 text-[11px]"
          data-testid="word-correction-popover"
        >
          <span className="font-medium text-text-secondary">Fix spelling:</span>
          <span className="rounded bg-background-secondary px-1.5 py-0.5 line-through text-text-muted">
            {wordPopover.wrongWord}
          </span>
          <span className="text-text-muted">→</span>
          <Input
            value={wordPopover.replacement}
            autoFocus
            onChange={(e) => setWordPopover({ ...wordPopover, replacement: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void applyWordCorrection()
              if (e.key === 'Escape') setWordPopover(null)
            }}
            className="h-6 w-36 text-[11px]"
          />
          <label className="flex items-center gap-1 text-[10px] text-text-secondary">
            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native checkbox */}
            <input
              type="checkbox"
              checked={wordPopover.replaceAll}
              onChange={(e) => setWordPopover({ ...wordPopover, replaceAll: e.target.checked })}
            />
            Replace all in service
          </label>
          <label className="flex items-center gap-1 text-[10px] text-text-secondary">
            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native checkbox */}
            <input
              type="checkbox"
              checked={wordPopover.rememberFuture}
              onChange={(e) => setWordPopover({ ...wordPopover, rememberFuture: e.target.checked })}
            />
            Remember for future services
          </label>
          <Button
            type="button"
            variant="primary"
            size="xs"
            onClick={() => void applyWordCorrection()}
          >
            Save fix
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Cancel word fix"
            onClick={() => setWordPopover(null)}
            className="h-6 w-6 p-0"
          >
            <X size={12} />
          </Button>
        </div>
      )}

      {/* Scrollable synced transcript */}
      <div
        className="min-h-16 flex-1 overflow-y-auto px-md py-sm"
        onWheel={() => {
          userScrolledAtRef.current = Date.now()
        }}
        data-testid="synced-transcript-list"
      >
        {filtered.length === 0 ? (
          <p className="py-lg text-center text-[11px] text-text-muted">
            No phrases match “{query}”.
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {filtered.map((seg) => {
              const ts = formatElapsedMs(
                seg.startServiceUs == null
                  ? 0
                  : (clock?.resolve(seg.startServiceUs).relativeMs ?? seg.startServiceUs / 1000),
                { padMinutes: true }
              )
              const isHighlighted = highlightSet.has(seg.id)
              const isActive = activeSegmentId === seg.id
              const speaker = segmentSpeakerLabel(speakers, seg.id)
              const parts = speakers.bySegment.get(seg.id)
              const first = parts?.[0]
              const single =
                first &&
                parts?.every(
                  (p) =>
                    !p.turn.overlap &&
                    p.turn.speakerClusterId === first.turn.speakerClusterId &&
                    p.label === first.label
                )
                  ? first
                  : undefined
              const isEditing = editingId === seg.id

              return (
                <div
                  key={seg.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(seg.id, el)
                    else rowRefs.current.delete(seg.id)
                  }}
                  data-testid="transcript-segment-row"
                  data-highlighted={isHighlighted ? 'true' : 'false'}
                  className={[
                    'group relative flex items-start gap-3 rounded-lg border-2 px-2.5 py-2 transition-colors',
                    isHighlighted
                      ? 'border-amber-500/70 bg-amber-500/12'
                      : isActive
                        ? 'border-action-primary/70 bg-action-primary/12'
                        : 'border-transparent hover:bg-background-elevated/70'
                  ].join(' ')}
                >
                  {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control */}
                  <button
                    type="button"
                    disabled={!hasAudio || seg.startServiceUs == null}
                    onClick={() => {
                      setClickedSegmentId(seg.id)
                      onSeekSegment(seg)
                    }}
                    title={hasAudio ? `Jump to ${ts}` : ts}
                    className="mt-0.5 shrink-0 rounded px-1 font-mono text-[11px] font-semibold tabular-nums text-action-primary hover:bg-action-primary/10 disabled:cursor-default disabled:text-text-muted disabled:hover:bg-transparent"
                  >
                    <ReviewStamp us={seg.startServiceUs} clock={clock} />
                  </button>

                  <div className="min-w-0 flex-1">
                    {speaker && (
                      <div className="mb-0.5 inline-flex items-center gap-1.5 text-[10px] font-semibold text-text-secondary">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: single?.color ?? GROUP_COLOUR }}
                        />
                        <span>{speaker}</span>
                      </div>
                    )}
                    {isEditing ? (
                      <div className="flex flex-col gap-1.5">
                        <Textarea
                          value={editDraft}
                          autoFocus
                          rows={2}
                          onChange={(e) => setEditDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingId(null)
                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                              const next = editDraft.trim()
                              if (next) {
                                void onUpdateSegmentText(seg.id, next).then((ok) => {
                                  if (ok) setEditingId(null)
                                })
                              }
                            }
                          }}
                          className="w-full rounded border border-border-strong bg-background-primary p-1.5 text-[12px] leading-relaxed text-text-primary focus:outline-none focus:ring-1 focus:ring-action-primary"
                        />
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="primary"
                            size="xs"
                            onClick={() => {
                              const next = editDraft.trim()
                              if (next) {
                                void onUpdateSegmentText(seg.id, next).then((ok) => {
                                  if (ok) setEditingId(null)
                                })
                              }
                            }}
                          >
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p
                        onClick={() => {
                          if (hasAudio && !window.getSelection()?.toString()) {
                            setClickedSegmentId(seg.id)
                            onSeekSegment(seg)
                          }
                        }}
                        onDoubleClick={
                          cleaned || cleaning ? undefined : () => handleDoubleClickText(seg)
                        }
                        className="cursor-pointer select-text text-[12.5px] leading-relaxed text-text-primary [overflow-wrap:anywhere]"
                      >
                        {seg.text}
                      </p>
                    )}
                  </div>

                  {/* Hover-only block actions */}
                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        aria-label="Copy quote"
                        title="Copy quote"
                        data-testid="transcript-copy-btn"
                        onClick={() => void handleCopy(seg)}
                        className="h-6 w-6 p-0"
                      >
                        {copiedId === seg.id ? <Check size={13} /> : <Copy size={13} />}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        aria-label={isHighlighted ? 'Remove highlight' : 'Highlight quote'}
                        title={isHighlighted ? 'Remove highlight' : 'Highlight / Mark'}
                        data-testid="transcript-highlight-btn"
                        onClick={() => onToggleHighlight(seg.id)}
                        className={['h-6 w-6 p-0', isHighlighted ? 'text-amber-600' : ''].join(' ')}
                      >
                        <BookmarkSimple size={13} weight={isHighlighted ? 'fill' : 'regular'} />
                      </Button>
                      {!cleaned && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={cleaning}
                          aria-label="Edit block"
                          title="Edit text"
                          onClick={() => {
                            setEditingId(seg.id)
                            setEditDraft(seg.text)
                          }}
                          className="h-6 w-6 p-0"
                        >
                          <PencilSimple size={13} />
                        </Button>
                      )}
                      {single?.turn.speakerClusterId &&
                        voiceIds.has(single.turn.speakerClusterId) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            aria-label="Assign new speaker from here forward"
                            title="Split new speaker from here forward"
                            onClick={() => void onSplitSpeakerFromTurn(single.turn.id)}
                            className="h-6 w-6 p-0"
                          >
                            <Scissors size={13} />
                          </Button>
                        )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
