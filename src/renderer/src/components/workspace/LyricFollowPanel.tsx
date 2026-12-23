import React, { useCallback, useId, useState } from 'react'
import { isAutomationEnabled } from '../../../../shared/liveSuggestions/automation'
import { useLyricTrackingSession } from '../../hooks/useLyricTrackingSession'
import { usePresentationStore } from '../../stores/presentationStore'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Badge, Button } from '../ui'
import { buildLyricFollowViewModel } from '../../live/lyricFollowViewModel'
import { resolvePaginatedSlideId } from '../../utils/scriptureSlidesWithDisplayFit'
import { PANE_DENSITY_CLASS } from './paneDensity'

/**
 * Suggestions Only lyric-following surface (VRS-168).
 * Snapshots never mutate Preview/Live; Cue uses setActiveSlideId; Re-anchor uses IPC only.
 */
export const LyricFollowPanel: React.FC = () => {
  const session = useLyricTrackingSession()
  const automationLevel = useSettingsStore((s) => s.automationLevel)
  const suggestionsOnlyEnabled = isAutomationEnabled(automationLevel, 'suggestions')
  const setActiveSlideId = usePresentationStore((s) => s.setActiveSlideId)
  const liveSlides = usePresentationStore((s) => s.liveSlides)
  const [collapsed, setCollapsed] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const statusId = useId()

  const view = buildLyricFollowViewModel(session, { suggestionsOnlyEnabled })

  const resolveDeckSlideId = useCallback(
    (trackingSlideId: string): string => {
      if (liveSlides.some((slide) => slide.id === trackingSlideId)) return trackingSlideId
      return resolvePaginatedSlideId(trackingSlideId, liveSlides)
    },
    [liveSlides]
  )

  const cueToPreview = useCallback(
    (slideId: string) => {
      setActionError(null)
      const deckSlideId = resolveDeckSlideId(slideId)
      const liveId = useServiceFlowStore.getState().liveId
      const pres = usePresentationStore.getState()
      if (liveId) {
        pres.clearTransientPreviewSlides()
        useServiceFlowStore.getState().setActiveId(liveId)
      } else if (pres.liveSlides.length > 0) {
        pres.setTransientPreviewSlides(pres.liveSlides)
        pres.setPreviewSource(pres.liveTakenFrom?.takenFrom ?? null)
        useServiceFlowStore.getState().setActiveId('')
      }
      setActiveSlideId(deckSlideId)
      void window.api?.lyricTracking?.recordOperatorCue?.({ slideId: deckSlideId })
    },
    [resolveDeckSlideId, setActiveSlideId]
  )

  const reanchor = useCallback(
    async (slideId: string, occurrenceId?: string) => {
      setActionError(null)
      const api = window.api?.lyricTracking
      if (!api?.manualAnchor) {
        setActionError('Re-anchor unavailable')
        return
      }
      try {
        const result = await api.manualAnchor({
          slideId: resolveDeckSlideId(slideId),
          sourceRevision: session.sourceRevision ?? undefined,
          occurrenceId
        })
        if (!result.success) {
          setActionError(result.error?.message || 'Re-anchor failed')
        }
      } catch {
        setActionError('Re-anchor failed')
      }
    },
    [resolveDeckSlideId, session.sourceRevision]
  )

  if (!view.visible) return null

  return (
    <section
      data-testid="lyric-follow-panel"
      className="border-border-subtle bg-background-elevated flex min-h-0 flex-col border-t"
      aria-label="Lyric following suggestions"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-text-secondary text-xs font-medium uppercase tracking-wide">
              <span className={PANE_DENSITY_CLASS.labelVisible}>Lyric follow</span>
              <span className={PANE_DENSITY_CLASS.iconOnly} aria-hidden>
                Lyrics
              </span>
            </h2>
            <span data-testid="lyric-follow-automation" className="text-text-muted text-[10px]">
              Suggestions only
            </span>
            <Badge
              variant={
                view.modeLabel.toLowerCase().includes('instrumental') ? 'warning' : 'neutral'
              }
              data-testid="lyric-follow-mode"
              className="uppercase tracking-wide"
            >
              {view.modeLabel}
            </Badge>
            {view.confidenceBand !== 'none' ? (
              <span data-testid="lyric-follow-confidence" className="text-text-muted text-[10px]">
                {view.confidenceBand} confidence
              </span>
            ) : null}
            {view.source === 'manual' ? (
              <span
                className="text-text-muted text-[10px]"
                data-testid="lyric-follow-manual-source"
              >
                operator anchor
              </span>
            ) : null}
          </div>
          <p
            id={statusId}
            data-testid="lyric-follow-status"
            className="text-text-muted mt-0.5 truncate text-[11px]"
            role="status"
            aria-live="polite"
          >
            {view.statusMessage}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 shrink-0 px-2 text-xs"
          data-testid="lyric-follow-collapse"
          aria-expanded={!collapsed}
          aria-controls="lyric-follow-body"
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? 'Expand' : 'Collapse'}
        </Button>
      </header>

      {collapsed ? null : (
        <div
          id="lyric-follow-body"
          className={`flex min-h-0 flex-col gap-2 overflow-y-auto pb-2 ${PANE_DENSITY_CLASS.padding}`}
        >
          {view.health === 'ERROR' || view.health === 'DEGRADED' ? (
            <p
              className="text-[11px] text-status-danger"
              role="alert"
              data-testid="lyric-follow-health-alert"
            >
              {view.lastError || view.statusMessage}
            </p>
          ) : null}

          {view.showCurrentHighlight && view.current ? (
            <div
              data-testid="lyric-follow-current"
              className="border-border-subtle rounded-md border px-2 py-1.5"
            >
              <div className="text-text-muted text-[10px] uppercase tracking-wide">Current</div>
              <div className="text-text-primary text-sm font-medium">
                {view.current.occurrenceLabel}
              </div>
              <p className="text-text-secondary mt-0.5 line-clamp-2 text-xs">
                {view.current.linePreview}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 text-xs"
                  data-testid="lyric-follow-cue-current"
                  onClick={() => cueToPreview(view.current!.slideId)}
                >
                  Cue Preview
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  data-testid="lyric-follow-reanchor-current"
                  onClick={() => void reanchor(view.current!.slideId, view.current!.occurrenceId)}
                >
                  Re-anchor here
                </Button>
              </div>
            </div>
          ) : (
            <p data-testid="lyric-follow-no-current" className="text-text-muted text-[11px]">
              No confident current line — {view.modeLabel.toLowerCase()}.
            </p>
          )}

          {view.alternatives.length > 0 ? (
            <div data-testid="lyric-follow-alternatives" className="flex flex-col gap-1.5">
              <div className="text-text-muted text-[10px] uppercase tracking-wide">Suggestions</div>
              {view.alternatives.map((alt) => (
                <div
                  key={`${alt.occurrenceId}-${alt.slideId}`}
                  data-testid={`lyric-follow-alt-${alt.occurrenceId}`}
                  className="border-border-subtle flex flex-wrap items-center justify-between gap-2 rounded-md border px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="text-text-primary truncate text-xs font-medium">
                      {alt.kind === 'early'
                        ? `Likely next · ${alt.occurrenceLabel}`
                        : alt.occurrenceLabel}
                    </div>
                    <p className="text-text-secondary line-clamp-1 text-[11px]">
                      {alt.linePreview}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      data-testid={`lyric-follow-cue-${alt.slideId}`}
                      onClick={() => cueToPreview(alt.slideId)}
                    >
                      Cue
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      data-testid={`lyric-follow-reanchor-${alt.slideId}`}
                      onClick={() => void reanchor(alt.slideId, alt.occurrenceId)}
                    >
                      Anchor
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {actionError ? (
            <p className="text-[11px] text-status-danger" role="alert">
              {actionError}
            </p>
          ) : null}
        </div>
      )}
    </section>
  )
}
