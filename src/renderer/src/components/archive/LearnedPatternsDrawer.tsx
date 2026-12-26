import React, { useCallback, useEffect, useState } from 'react'
import { X, Sparkle, Trash } from '@phosphor-icons/react'
import type {
  LearnedPatternKind,
  LearnedPatternRecord
} from '../../../../shared/serviceReview/learnedPatterns'
import { Button, Input, useToast } from '../ui'

export interface LearnedPatternsDrawerProps {
  open: boolean
  onClose: () => void
}

const BUCKET_LABELS: Record<LearnedPatternRecord['recencyBucket'], string> = {
  active: 'Active',
  recent_weeks: 'Recent weeks',
  archive: 'Archive'
}

const KIND_LABELS: Record<LearnedPatternKind, string> = {
  speaker_translation: 'Preferred translation',
  spelling_correction: 'Spelling correction',
  custom_term: 'Custom term',
  opening_passage: 'Opening passage',
  theme_cooccurrence: 'Series & theme'
}

export function LearnedPatternsDrawer({
  open,
  onClose
}: LearnedPatternsDrawerProps): React.ReactElement | null {
  const { toast } = useToast()
  const [patterns, setPatterns] = useState<LearnedPatternRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const fetchPatterns = useCallback(async (includeAll: boolean) => {
    const res = await window.api?.serviceArchive?.listLearnedPatterns?.({
      includeHistorical: includeAll,
      includeDismissed: includeAll
    })
    if (!res?.success || !Array.isArray(res.data)) {
      throw new Error(res?.error?.message ?? 'Could not load learned patterns.')
    }
    return res.data
  }, [])

  useEffect(() => {
    if (!open) return
    let active = true
    void Promise.resolve()
      .then(async () => {
        if (active) {
          setLoading(true)
          setLoadError(null)
        }
        const rows = await fetchPatterns(showAll)
        if (active) setPatterns(rows)
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Could not load learned patterns.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, showAll, fetchPatterns])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleSaveOverride = async (pattern: LearnedPatternRecord): Promise<void> => {
    if (busyId) return
    setBusyId(pattern.id)
    try {
      const raw = drafts[pattern.id] ?? pattern.overrideValue ?? ''
      const value = raw.trim() || null
      const res = await window.api?.serviceArchive?.overrideLearnedPattern?.(pattern.id, value)
      if (res?.success && res.data?.updated) {
        toast('Pattern override saved', 'success')
        const rows = await fetchPatterns(showAll)
        setPatterns(rows)
      } else {
        toast('Could not update pattern override', 'warning')
      }
    } catch {
      toast('Could not update pattern override', 'warning')
    } finally {
      setBusyId(null)
    }
  }

  const handleDismiss = async (pattern: LearnedPatternRecord): Promise<void> => {
    if (busyId) return
    setBusyId(pattern.id)
    try {
      const res = await window.api?.serviceArchive?.dismissLearnedPattern?.(pattern.id)
      if (res?.success && res.data?.dismissed) {
        window.dispatchEvent(
          new CustomEvent('versai:pattern-dismissed', {
            detail: { patternKey: pattern.patternKey }
          })
        )
        if (showAll) {
          const rows = await fetchPatterns(showAll)
          setPatterns(rows)
        } else {
          setPatterns((prev) => prev.filter((p) => p.patternKey !== pattern.patternKey))
        }
        toast('Pattern dismissed — pending and future hints suppressed', 'success')
      } else {
        toast('Could not dismiss pattern', 'warning')
      }
    } catch {
      toast('Could not dismiss pattern', 'warning')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      data-testid="learned-patterns-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="learned-patterns-title"
        className="flex h-full w-full max-w-md flex-col border-l border-border-subtle bg-background-primary shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-md py-sm">
          <div className="flex items-center gap-2">
            <Sparkle size={16} className="text-action-primary" />
            <h2 id="learned-patterns-title" className="text-[13px] font-semibold text-text-primary">
              Learned Patterns
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setShowAll((v) => !v)}
              className="text-[10px]"
            >
              {showAll ? 'Active only' : 'Show history'}
            </Button>
            <Button type="button" variant="ghost" size="xs" aria-label="Close" onClick={onClose}>
              <X size={14} />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-md">
          {loading ? (
            <p className="text-[11px] text-text-muted">Loading learned patterns…</p>
          ) : loadError ? (
            <p className="text-[11px] text-action-danger" role="alert">
              {loadError}
            </p>
          ) : patterns.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-text-muted">
              No active learned patterns yet. Patterns appear as reviewed services establish
              recurring speaker preferences, spelling corrections, or themes.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {patterns.map((pattern) => {
                const draft = drafts[pattern.id] ?? pattern.overrideValue ?? ''
                const isClosed = pattern.validUntil !== null
                const isDismissed = pattern.dismissedAt !== null
                const isBusy = busyId === pattern.id
                return (
                  <li
                    key={pattern.id}
                    className="flex flex-col gap-2 rounded-md border border-border-subtle bg-background-elevated/50 p-sm text-[11px]"
                    data-testid="learned-pattern-item"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-text-primary">
                          {pattern.subjectLabel} → {pattern.overrideValue || pattern.valueLabel}
                        </div>
                        <div className="text-[10px] text-text-muted">
                          {KIND_LABELS[pattern.kind]} · {BUCKET_LABELS[pattern.recencyBucket]} ·{' '}
                          {pattern.recurrenceCount}× · score {pattern.seasonalScore.toFixed(2)}
                          {isClosed ? ' · Historical' : ''}
                          {isDismissed ? ' · Dismissed' : ''}
                        </div>
                      </div>
                      {!isDismissed && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={isBusy}
                          aria-label={`Dismiss ${pattern.subjectLabel}`}
                          onClick={() => void handleDismiss(pattern)}
                          className="text-text-muted hover:text-action-danger"
                        >
                          <Trash size={12} />
                          <span className="ml-1 text-[10px]">Dismiss</span>
                        </Button>
                      )}
                    </div>

                    {pattern.evidence.length > 0 && (
                      <div className="text-[10px] text-text-secondary">
                        Evidence:{' '}
                        {pattern.evidence
                          .slice(-3)
                          .map((e) => e.label)
                          .join(', ')}
                      </div>
                    )}

                    {!isClosed && !isDismissed && (
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={draft}
                          maxLength={120}
                          disabled={isBusy}
                          placeholder="Override value…"
                          aria-label={`Override ${pattern.subjectLabel}`}
                          onChange={(e) =>
                            setDrafts((prev) => ({ ...prev, [pattern.id]: e.target.value }))
                          }
                          className="h-6 flex-1 text-[10px]"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          disabled={isBusy}
                          onClick={() => void handleSaveOverride(pattern)}
                          className="h-6 px-2 text-[10px]"
                        >
                          Save
                        </Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
