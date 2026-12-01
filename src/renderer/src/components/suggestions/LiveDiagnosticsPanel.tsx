import React from 'react'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button } from '../ui'

function Section({
  title,
  children,
  defaultOpen = false
}: {
  title: string
  children: React.ReactNode
  defaultOpen?: boolean
}): React.ReactElement {
  return (
    <details className="border-border-subtle border-b py-1" open={defaultOpen}>
      <summary className="cursor-pointer py-1 font-semibold text-text-primary select-none">
        {title}
      </summary>
      <div className="pb-2 pl-1 text-text-secondary">{children}</div>
    </details>
  )
}

export interface LiveDiagnosticsPanelProps {
  /**
   * When true, render embedded inside the collapsible Diagnostics workspace panel
   * (omits duplicate outer title, border, and standalone scroll cap).
   */
  embedded?: boolean
}

export const LiveDiagnosticsPanel: React.FC<LiveDiagnosticsPanelProps> = ({ embedded = false }) => {
  const enabled = useSettingsStore((s) => s.liveSuggestionDiagnosticsEnabled)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const diagnostics = useLiveSuggestionStore((s) => s.diagnostics)
  const exportDiagnosticsJson = useLiveSuggestionStore((s) => s.exportDiagnosticsJson)

  if (!enabled || !audioCaptureEnabled) {
    return null
  }

  const trackerEntries = Object.entries(diagnostics.tracker.trackerByRef)
  const audio = diagnostics.audio
  const vad = diagnostics.vad
  const transcription = diagnostics.transcription
  const fusion = diagnostics.lastFusion

  const exportButton = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-7 px-2"
      data-testid="live-diagnostics-export"
      onClick={() => {
        const blob = new Blob([exportDiagnosticsJson()], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `versai-live-diagnostics-${Date.now()}.json`
        anchor.click()
        URL.revokeObjectURL(url)
      }}
    >
      Export JSON
    </Button>
  )

  return (
    <aside
      className={
        embedded
          ? 'bg-background-elevated px-3 py-2 text-[11px] text-text-secondary'
          : 'border-border-subtle bg-background-elevated text-text-secondary max-h-80 overflow-auto border-t p-3 text-xs'
      }
      aria-label="Live suggestion diagnostics"
      data-testid="live-diagnostics-panel"
    >
      <div
        className={`mb-2 flex items-center gap-2 ${embedded ? 'justify-end' : 'justify-between'}`}
      >
        {!embedded ? (
          <span className="text-text-primary font-semibold text-[10px] uppercase tracking-wider">
            Diagnostics
          </span>
        ) : null}
        {exportButton}
      </div>

      <Section title="Audio" defaultOpen={!embedded}>
        {audio ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-text-muted">Dropped frames</dt>
            <dd className="text-text-primary" data-testid="live-diagnostics-dropped-frames">
              {audio.droppedFrames}
            </dd>
            <dt className="text-text-muted">Queue</dt>
            <dd className="text-text-primary">
              {audio.queueLength}/{audio.queueCapacity}
            </dd>
            <dt className="text-text-muted">Level RMS</dt>
            <dd className="text-text-primary">{audio.levelRms.toFixed(4)}</dd>
            <dt className="text-text-muted">Consumer paused</dt>
            <dd className="text-text-primary">{audio.consumerPaused ? 'yes' : 'no'}</dd>
          </dl>
        ) : (
          <p className="text-text-secondary">Waiting for audio stats…</p>
        )}
      </Section>

      <Section title="VAD">
        {vad ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt>Enabled</dt>
              <dd>{vad.enabled ? 'yes' : 'no'}</dd>
              <dt>In speech</dt>
              <dd data-testid="live-diagnostics-vad-in-speech">{vad.inSpeech ? 'yes' : 'no'}</dd>
              <dt>Audio clock</dt>
              <dd>{vad.audioTimeMs} ms</dd>
            </dl>
            {vad.recentEvents.length > 0 ? (
              <ul className="mt-2 space-y-0.5 font-mono" data-testid="live-diagnostics-vad-events">
                {vad.recentEvents.slice(-6).map((event, index) => (
                  <li key={`${event.type}-${event.audioTimeMs}-${index}`}>
                    {event.type} @ {event.audioTimeMs} ms
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p>Waiting for VAD snapshot…</p>
        )}
      </Section>

      <Section title="Transcription">
        {transcription ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt>Raw (last)</dt>
            <dd className="truncate" data-testid="live-diagnostics-raw-hypothesis">
              {transcription.lastHypothesis?.text ?? '—'}
            </dd>
            <dt>Committed</dt>
            <dd className="break-words" data-testid="live-diagnostics-committed">
              {transcription.displayCommitted || '—'}
            </dd>
            <dt>Provisional</dt>
            <dd className="italic break-words">{transcription.displayProvisional || '—'}</dd>
            <dt>Retrieval tier</dt>
            <dd className="break-words">{transcription.retrievalCommitted || '—'}</dd>
          </dl>
        ) : (
          <p>Waiting for transcript…</p>
        )}
      </Section>

      <Section title="Triggers" defaultOpen={!embedded}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt>Last reason</dt>
          <dd>{diagnostics.lastTrigger?.reason ?? '—'}</dd>
          <dt>Last query</dt>
          <dd className="truncate">{diagnostics.lastTrigger?.queryText ?? '—'}</dd>
          <dt>History</dt>
          <dd>{diagnostics.triggers.length}</dd>
        </dl>
        {diagnostics.triggers.length > 0 ? (
          <ul className="mt-2 max-h-24 space-y-1 overflow-auto font-mono">
            {[...diagnostics.triggers].reverse().map((trigger) => (
              <li key={trigger.id} title={trigger.queryText}>
                {trigger.reason}: {trigger.queryText.slice(0, 48)}
                {trigger.queryText.length > 48 ? '…' : ''}
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title="Fusion">
        {fusion ? (
          <>
            <p className="text-[10px]">
              RRF k={fusion.rrfK}; ref {fusion.referenceHits.length} / lex{' '}
              {fusion.lexicalHits.length} / sem {fusion.semanticHits.length}
            </p>
            <ul className="mt-2 space-y-1 font-mono" data-testid="live-diagnostics-fusion">
              {fusion.fused.slice(0, 6).map((row) => (
                <li key={row.canonicalVerseId}>
                  {row.canonicalVerseId} score={row.fusedScore.toFixed(4)} [
                  {row.contributions
                    .map((c) => `${c.source}:${c.rank}=${c.rrfContribution.toFixed(4)}`)
                    .join(', ')}
                  ]
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No fusion debug yet — runs on the next live search.</p>
        )}
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt>Candidates</dt>
          <dd>{diagnostics.lastCandidateCount}</dd>
          <dt>Partial semantic</dt>
          <dd>{diagnostics.retrievalPartialSemantic ? 'yes' : 'no'}</dd>
          <dt>Semantic outcome</dt>
          <dd>{diagnostics.semanticOutcome ?? 'n/a'}</dd>
        </dl>
      </Section>

      <Section title="Tracker">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt>Tracked refs</dt>
          <dd>{trackerEntries.length}</dd>
        </dl>
        {trackerEntries.length > 0 ? (
          <ul className="mt-2 space-y-1 font-mono">
            {trackerEntries.slice(0, 8).map(([ref, state]) => (
              <li key={ref}>
                {ref} score={state.smoothedScore.toFixed(4)} visible=
                {state.visible ? 'y' : 'n'} rank={state.rank}
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
    </aside>
  )
}
