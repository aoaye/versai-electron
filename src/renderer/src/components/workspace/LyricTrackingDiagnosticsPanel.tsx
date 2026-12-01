import React, { useCallback, useEffect, useState } from 'react'
import type { LyricDiagnosticsSnapshot } from '../../../../shared/lyricTracking/diagnostics'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button, Checkbox } from '../ui'

export interface LyricTrackingDiagnosticsPanelProps {
  embedded?: boolean
}

export const LyricTrackingDiagnosticsPanel: React.FC<LyricTrackingDiagnosticsPanelProps> = ({
  embedded = false
}) => {
  const enabled = useSettingsStore((s) => s.lyricTrackingDiagnosticsEnabled)
  const [snapshot, setSnapshot] = useState<LyricDiagnosticsSnapshot | null>(null)
  const [includeRawText, setIncludeRawText] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const api = window.api?.lyricTracking
    if (!api?.getDiagnostics) return
    try {
      const result = await api.getDiagnostics({ includeRawText: false })
      if (result.success && result.data) {
        setSnapshot(result.data)
        setError(null)
      } else {
        setError(result.error?.message || 'Failed to load diagnostics')
      }
    } catch {
      setError('Failed to load diagnostics')
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => {
      void refresh()
    }, 1500)
    return () => window.clearInterval(id)
  }, [enabled, refresh])

  if (!enabled) return null

  const exportJson = async (): Promise<void> => {
    const api = window.api?.lyricTracking
    if (!api?.getDiagnostics) return
    if (includeRawText) {
      const ok = window.confirm(
        'Include raw transcript text in this export? This may contain private service content.'
      )
      if (!ok) return
    }
    const result = await api.getDiagnostics({ includeRawText })
    if (!result.success || !result.data) return
    const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `versai-lyric-diagnostics-${Date.now()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const latest = snapshot?.traces[snapshot.traces.length - 1]

  return (
    <aside
      className={
        embedded
          ? 'bg-background-elevated px-3 py-2 text-[11px] text-text-secondary'
          : 'border-border-subtle text-text-secondary max-h-[40%] min-h-0 shrink-0 overflow-auto border-t bg-background-elevated px-md py-sm text-[11px]'
      }
      aria-label="Lyric tracking diagnostics"
      data-testid="lyric-tracking-diagnostics-panel"
    >
      <div
        className={`mb-2 flex flex-wrap items-center gap-2 ${embedded ? 'justify-end' : 'justify-between'}`}
      >
        {!embedded ? (
          <div className="font-semibold text-text-primary">Lyric tracking diagnostics</div>
        ) : null}
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[10px]">
            <Checkbox
              checked={includeRawText}
              onCheckedChange={(checked) => setIncludeRawText(checked === true)}
              data-testid="lyric-diagnostics-raw-consent"
              aria-label="Include raw text on export"
            />
            Include raw text on export
          </label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            data-testid="lyric-diagnostics-export"
            onClick={() => void exportJson()}
          >
            Export JSON
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            data-testid="lyric-diagnostics-refresh"
            onClick={() => void refresh()}
          >
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <p className="text-status-danger" role="alert">
          {error}
        </p>
      ) : null}

      {snapshot ? (
        <>
          <div data-testid="lyric-diagnostics-queue">
            health {snapshot.health} · queue f{snapshot.queue.factual}/c{snapshot.queue.committed}
            {snapshot.queue.provisionalPending ? ' · provisional' : ''} · dropped{' '}
            {snapshot.queue.dropped} · overwrites {snapshot.queue.provisionalOverwrites}
          </div>
          <div data-testid="lyric-diagnostics-latency">
            latency p50 {snapshot.latencyP50Ms ?? '—'}ms · p95 {snapshot.latencyP95Ms ?? '—'}ms ·
            traces {snapshot.traces.length}
          </div>
          {latest ? (
            <div className="mt-2" data-testid="lyric-diagnostics-latest">
              <div>
                latest {latest.traceId} · mode {latest.mode ?? '—'} ·{' '}
                {latest.transitionReason ?? '—'}
              </div>
              <div>
                confidence {latest.confidence?.toFixed(2) ?? '—'} · slide {latest.slideId ?? '—'} ·
                scope {latest.evidence?.scope ?? '—'} · candidates{' '}
                {latest.evidence?.candidateCount ?? 0}
              </div>
              <div>
                committed {latest.transcriptCommittedPreview ?? '—'}
                {latest.operatorAction ? ` · operator ${latest.operatorAction}` : ''}
                {latest.parentTraceId ? ` · parent ${latest.parentTraceId}` : ''}
                {latest.displayedSlideId ? ` · displayed ${latest.displayedSlideId}` : ''}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-text-muted">No traces yet — wait for transcript evidence.</p>
          )}
        </>
      ) : (
        <p className="text-text-muted">Loading… click Refresh or wait for the next poll.</p>
      )}
    </aside>
  )
}
