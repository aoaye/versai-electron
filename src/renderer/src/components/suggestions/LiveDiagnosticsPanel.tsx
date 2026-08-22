import React from 'react'
import { useLiveSuggestionStore } from '../../stores/liveSuggestionStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { Button } from '../ui'

export const LiveDiagnosticsPanel: React.FC = () => {
  const enabled = useSettingsStore((s) => s.liveSuggestionDiagnosticsEnabled)
  const audioCaptureEnabled = useSettingsStore((s) => s.audioCaptureEnabled)
  const diagnostics = useLiveSuggestionStore((s) => s.diagnostics)
  const exportDiagnosticsJson = useLiveSuggestionStore((s) => s.exportDiagnosticsJson)

  if (!enabled || !audioCaptureEnabled) {
    return null
  }

  const trackerEntries = Object.entries(diagnostics.tracker.trackerByRef)

  return (
    <aside
      className="border-border-subtle bg-surface-muted/40 text-muted max-h-64 overflow-auto border-t p-3 text-xs"
      aria-label="Live suggestion diagnostics"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-foreground font-medium">Live diagnostics</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2"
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
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt>Last trigger</dt>
        <dd>{diagnostics.lastTrigger?.reason ?? '—'}</dd>
        <dt>Query</dt>
        <dd className="truncate">{diagnostics.lastTrigger?.queryText ?? '—'}</dd>
        <dt>Candidates</dt>
        <dd>{diagnostics.lastCandidateCount}</dd>
        <dt>Partial semantic</dt>
        <dd>{diagnostics.retrievalPartialSemantic ? 'yes' : 'no'}</dd>
        <dt>Tracker refs</dt>
        <dd>{trackerEntries.length}</dd>
      </dl>
      {trackerEntries.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {trackerEntries.slice(0, 8).map(([ref, state]) => (
            <li key={ref} className="font-mono">
              {ref} score={state.smoothedScore.toFixed(4)} visible=
              {state.visible ? 'y' : 'n'} rank={state.rank}
            </li>
          ))}
        </ul>
      ) : null}
    </aside>
  )
}
