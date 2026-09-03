import React, { useCallback, useEffect, useRef } from 'react'
import { Button } from '../ui'
import { PANE_DENSITY_CLASS } from '../workspace/paneDensity'
import { useServiceReviewStore, type ServiceReviewRunMeta } from '../../stores/serviceReviewStore'
import { useSettingsStore } from '../../stores/settingsStore'
import type { AnalysisDomain } from '../../../../shared/serviceUnderstanding/review/previewDownstreamStale'
import { ServiceReviewTimeline } from './ServiceReviewTimeline'
import { ServiceReviewEvidenceInspector } from './ServiceReviewEvidenceInspector'
import { ServiceReviewCandidates } from './ServiceReviewCandidates'
import { ServiceReviewNotes } from './ServiceReviewNotes'
import { ServiceReviewStaleDialog } from './ServiceReviewStaleDialog'

function downloadText(filename: string, contents: string, mime: string): void {
  const blob = new Blob([contents], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export interface ServiceReviewWorkspaceProps {
  onClose?: () => void
}

export function ServiceReviewWorkspace({
  onClose
}: ServiceReviewWorkspaceProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const retentionMode = useSettingsStore((s) => s.transcriptRetentionMode)

  const selectedRunId = useServiceReviewStore((s) => s.selectedRunId)
  const lastReviewableRun = useServiceReviewStore((s) => s.lastReviewableRun)
  const loading = useServiceReviewStore((s) => s.loading)
  const busy = useServiceReviewStore((s) => s.busy)
  const cancelling = useServiceReviewStore((s) => s.cancelling)
  const lastError = useServiceReviewStore((s) => s.lastError)
  const timelineSegments = useServiceReviewStore((s) => s.timelineSegments)
  const alignmentPairs = useServiceReviewStore((s) => s.alignmentPairs)
  const topicOccurrences = useServiceReviewStore((s) => s.topicOccurrences)
  const factOccurrences = useServiceReviewStore((s) => s.factOccurrences)
  const noteCurrent = useServiceReviewStore((s) => s.noteCurrent)
  const noteAccepted = useServiceReviewStore((s) => s.noteAccepted)
  const transcriptSession = useServiceReviewStore((s) => s.transcriptSession)
  const transcriptSegments = useServiceReviewStore((s) => s.transcriptSegments)
  const selection = useServiceReviewStore((s) => s.selection)
  const stalePreview = useServiceReviewStore((s) => s.stalePreview)

  const loadRun = useServiceReviewStore((s) => s.loadRun)
  const selectClaim = useServiceReviewStore((s) => s.selectClaim)
  const clearSelection = useServiceReviewStore((s) => s.clearSelection)
  const previewRerun = useServiceReviewStore((s) => s.previewRerun)
  const clearStalePreview = useServiceReviewStore((s) => s.clearStalePreview)
  const executeRerun = useServiceReviewStore((s) => s.executeRerun)
  const cancelBusy = useServiceReviewStore((s) => s.cancelBusy)
  const confirmFact = useServiceReviewStore((s) => s.confirmFact)
  const dismissFact = useServiceReviewStore((s) => s.dismissFact)
  const acceptNotes = useServiceReviewStore((s) => s.acceptNotes)
  const exportNotesMarkdown = useServiceReviewStore((s) => s.exportNotesMarkdown)
  const exportNotesJson = useServiceReviewStore((s) => s.exportNotesJson)
  const deleteTranscriptAndDerived = useServiceReviewStore((s) => s.deleteTranscriptAndDerived)
  const setRetentionMode = useServiceReviewStore((s) => s.setRetentionMode)

  useEffect(() => {
    setRetentionMode(retentionMode)
  }, [retentionMode, setRetentionMode])

  useEffect(() => {
    if (selectedRunId) {
      void loadRun(selectedRunId)
      return
    }
    if (lastReviewableRun) {
      void loadRun(lastReviewableRun.id)
    }
  }, [selectedRunId, lastReviewableRun, loadRun])

  const runMeta: ServiceReviewRunMeta | null =
    lastReviewableRun && (!selectedRunId || lastReviewableRun.id === selectedRunId)
      ? lastReviewableRun
      : selectedRunId
        ? {
            id: selectedRunId,
            title: 'Service run',
            status: 'ENDED',
            startedAt: new Date(0),
            endedAt: null
          }
        : null

  const requestRerun = useCallback(
    (scope: AnalysisDomain) => {
      previewRerun(scope)
    },
    [previewRerun]
  )

  const handleExportMd = useCallback(async () => {
    const md = await exportNotesMarkdown()
    if (md != null)
      downloadText(`service-notes-${selectedRunId ?? 'export'}.md`, md, 'text/markdown')
  }, [exportNotesMarkdown, selectedRunId])

  const handleExportJson = useCallback(async () => {
    const json = await exportNotesJson()
    if (json != null)
      downloadText(`service-notes-${selectedRunId ?? 'export'}.json`, json, 'application/json')
  }, [exportNotesJson, selectedRunId])

  const handleDelete = useCallback(async () => {
    const ok = window.confirm(
      'Delete transcript segments and derived analysis for this run? This cannot be undone.'
    )
    if (!ok) return
    await deleteTranscriptAndDerived()
  }, [deleteTranscriptAndDerived])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (stalePreview) {
          e.stopPropagation()
          clearStalePreview()
          return
        }
        if (selection) {
          e.stopPropagation()
          clearSelection()
          return
        }
        onClose?.()
      }
    },
    [stalePreview, selection, clearStalePreview, clearSelection, onClose]
  )

  return (
    <div
      ref={rootRef}
      className={`@container relative flex h-full min-h-0 w-full flex-col bg-background text-text-primary ${PANE_DENSITY_CLASS.padding}`}
      data-testid="service-review-workspace"
      data-workspace-panel="service-review"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      aria-label="Service Review workspace"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-2xs border-b border-border-subtle pb-2xs">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xs font-bold text-text-primary">
            Service Review
            {runMeta ? (
              <span className="ml-2xs font-medium text-text-secondary">— {runMeta.title}</span>
            ) : null}
          </h2>
          <p className="text-[9px] text-text-muted" data-testid="service-review-retention">
            Retention: {retentionMode}
            {transcriptSession
              ? ` · Session ${transcriptSession.status} (${transcriptSession.retentionMode})`
              : ' · No transcript session'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2xs">
          {(
            [
              ['timeline', 'Timeline'],
              ['planAlignment', 'Plan'],
              ['topics', 'Topics'],
              ['facts', 'Facts'],
              ['notes', 'Notes']
            ] as const
          ).map(([scope, label]) => (
            <Button
              key={scope}
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || !selectedRunId}
              className="h-6 text-[9px]"
              aria-label={`Rerun ${label} with stale impact preview`}
              onClick={() => requestRerun(scope)}
            >
              Rerun {label}
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!busy}
            className="h-6 text-[9px]"
            aria-label="Cancel analysis progress"
            data-testid="service-review-cancel"
            onClick={() => void cancelBusy()}
          >
            {cancelling ? 'Cancelling…' : 'Cancel'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !selectedRunId}
            className="h-6 text-[9px]"
            aria-label="Export notes as Markdown"
            onClick={() => void handleExportMd()}
          >
            Export MD
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !selectedRunId}
            className="h-6 text-[9px]"
            aria-label="Export notes as JSON"
            onClick={() => void handleExportJson()}
          >
            Export JSON
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !selectedRunId}
            className="h-6 text-[9px] text-action-danger"
            aria-label="Delete transcript and derived data"
            data-testid="service-review-delete"
            onClick={() => void handleDelete()}
          >
            Delete…
          </Button>
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px]"
              aria-label="Close Service Review"
              data-testid="service-review-close"
              onClick={onClose}
            >
              Close
            </Button>
          ) : null}
        </div>
      </header>

      {lastError ? (
        <p className="shrink-0 py-2xs text-[10px] text-action-danger" role="alert">
          {lastError}
        </p>
      ) : null}

      {!runMeta && !loading ? (
        <p className="p-md text-[11px] text-text-muted" data-testid="service-review-empty">
          End or interrupt a service run, then open Service Review to inspect evidence and notes.
          Opening Review does not mutate Preview or Live.
        </p>
      ) : loading ? (
        <p className="p-md text-[11px] text-text-muted" role="status">
          Loading review data…
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col @[640px]:flex-row">
          <div className="flex min-h-0 min-w-0 flex-[1.2] flex-col">
            <ServiceReviewTimeline
              timelineSegments={timelineSegments}
              topicOccurrences={topicOccurrences}
              alignmentPairs={alignmentPairs}
              selectedId={selection?.id ?? null}
              onSelect={selectClaim}
            />
            <ServiceReviewCandidates
              factOccurrences={factOccurrences}
              selectedId={selection?.id ?? null}
              busy={busy}
              onSelect={selectClaim}
              onConfirm={(id) => void confirmFact(id)}
              onDismiss={(id) => void dismissFact(id)}
            />
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col @[900px]:flex-row">
            <ServiceReviewEvidenceInspector
              selection={selection}
              transcriptSegments={transcriptSegments}
              onClear={clearSelection}
            />
            <ServiceReviewNotes
              noteCurrent={noteCurrent}
              noteAccepted={noteAccepted}
              selectedId={selection?.id ?? null}
              busy={busy}
              onSelect={selectClaim}
              onAccept={() => void acceptNotes()}
              onRequestNoteRegen={() => requestRerun('notes')}
            />
          </div>
        </div>
      )}

      <ServiceReviewStaleDialog
        preview={stalePreview}
        busy={busy}
        onCancel={clearStalePreview}
        onConfirm={(scope, options) => void executeRerun(scope, options)}
      />
    </div>
  )
}
