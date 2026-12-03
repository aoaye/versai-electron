import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { Button, Dropdown, Tabs, type DropdownItem } from '../ui'
import { PANE_DENSITY_CLASS } from '../workspace/paneDensity'
import { useServiceReviewStore, type ServiceReviewRunMeta } from '../../stores/serviceReviewStore'
import { useSettingsStore } from '../../stores/settingsStore'
import type { AnalysisDomain } from '../../../../shared/serviceUnderstanding/review/previewDownstreamStale'
import { ServiceReviewTimeline } from './ServiceReviewTimeline'
import { ServiceReviewEvidenceInspector } from './ServiceReviewEvidenceInspector'
import { ServiceReviewCandidates } from './ServiceReviewCandidates'
import { ServiceReviewNotes } from './ServiceReviewNotes'
import { ServiceReviewStaleDialog } from './ServiceReviewStaleDialog'
import { ServiceReviewSpeakersPanel } from './ServiceReviewSpeakersPanel'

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
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'facts' | 'speakers'>('overview')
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

  // Speaker layer bindings
  const diarizationRun = useServiceReviewStore((s) => s.diarizationRun)
  const diarizationSummary = useServiceReviewStore((s) => s.diarizationSummary)
  const speakerClusters = useServiceReviewStore((s) => s.speakerClusters)
  const speakerTurns = useServiceReviewStore((s) => s.speakerTurns)
  const participants = useServiceReviewStore((s) => s.participants)
  const assignments = useServiceReviewStore((s) => s.assignments)
  const suggestions = useServiceReviewStore((s) => s.suggestions)
  const persons = useServiceReviewStore((s) => s.persons)
  const speakerPlaybackUri = useServiceReviewStore((s) => s.speakerPlaybackUri)
  const speakerRecordingOriginUs = useServiceReviewStore((s) => s.speakerRecordingOriginUs)
  const speakerRecordingSampleRate = useServiceReviewStore((s) => s.speakerRecordingSampleRate)
  const speakerClockMappingSegments = useServiceReviewStore((s) => s.speakerClockMappingSegments)
  const speakerSelection = useServiceReviewStore((s) => s.speakerSelection)
  const speakerBusy = useServiceReviewStore((s) => s.speakerBusy)
  const speakerError = useServiceReviewStore((s) => s.speakerError)
  const speakerStalePreview = useServiceReviewStore((s) => s.speakerStalePreview)
  const speakerUndoStack = useServiceReviewStore((s) => s.speakerUndoStack)
  const selectSpeaker = useServiceReviewStore((s) => s.selectSpeaker)
  const assignCluster = useServiceReviewStore((s) => s.assignCluster)
  const assignTurn = useServiceReviewStore((s) => s.assignTurn)
  const acceptSpeakerSuggestion = useServiceReviewStore((s) => s.acceptSpeakerSuggestion)
  const rejectSpeakerSuggestion = useServiceReviewStore((s) => s.rejectSpeakerSuggestion)
  const bulkAcceptSpeakerSuggestions = useServiceReviewStore((s) => s.bulkAcceptSpeakerSuggestions)
  const splitSpeakerTurn = useServiceReviewStore((s) => s.splitSpeakerTurn)
  const mergeSpeakerTurns = useServiceReviewStore((s) => s.mergeSpeakerTurns)
  const relabelSpeakerCluster = useServiceReviewStore((s) => s.relabelSpeakerCluster)
  const correctSpeakerBoundary = useServiceReviewStore((s) => s.correctSpeakerBoundary)
  const createParticipant = useServiceReviewStore((s) => s.createParticipant)
  const createSpeakerPerson = useServiceReviewStore((s) => s.createSpeakerPerson)
  const linkParticipantToPerson = useServiceReviewStore((s) => s.linkParticipantToPerson)
  const undoSpeakerEdit = useServiceReviewStore((s) => s.undoSpeakerEdit)
  const clearSpeakerStalePreview = useServiceReviewStore((s) => s.clearSpeakerStalePreview)
  const clearSpeakerError = useServiceReviewStore((s) => s.clearSpeakerError)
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
      <header className="flex shrink-0 flex-wrap items-center gap-2xs border-b border-border-subtle pb-xs">
        <div className="min-w-0 flex-1">
          <h2
            className="truncate text-base font-bold tracking-tight text-text-primary"
            data-testid="service-review-heading"
          >
            Service Review
            {runMeta ? (
              <span className="ml-2xs text-xs font-medium text-text-secondary">
                — {runMeta.title}
              </span>
            ) : null}
          </h2>
          <p className="text-2xs text-text-muted" data-testid="service-review-retention">
            Retention: {retentionMode}
            {transcriptSession
              ? ` · Session ${transcriptSession.status} (${transcriptSession.retentionMode})`
              : ' · No transcript session'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-xs">
          <Dropdown
            align="right"
            trigger={
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={busy || !selectedRunId}
                className="gap-1"
                data-testid="service-review-rerun-menu"
              >
                <span>Rerun</span>
                <CaretDown size={10} />
              </Button>
            }
            items={
              [
                ['timeline', 'Rerun Timeline'],
                ['planAlignment', 'Rerun Plan Alignment'],
                ['topics', 'Rerun Topics'],
                ['facts', 'Rerun Facts'],
                ['notes', 'Rerun Notes']
              ].map(([scope, label]) => ({
                id: scope,
                label,
                disabled: busy || !selectedRunId,
                onClick: () => requestRerun(scope as AnalysisDomain)
              })) satisfies DropdownItem[]
            }
          />
          {busy ? (
            <Button
              type="button"
              variant="secondary"
              size="xs"
              aria-label="Cancel analysis progress"
              data-testid="service-review-cancel"
              onClick={() => void cancelBusy()}
            >
              {cancelling ? 'Cancelling…' : 'Cancel'}
            </Button>
          ) : null}
          <Dropdown
            align="right"
            trigger={
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={busy || !selectedRunId}
                className="gap-1"
                data-testid="service-review-actions-menu"
              >
                <span>Export & More</span>
                <CaretDown size={10} />
              </Button>
            }
            items={[
              {
                id: 'export-md',
                label: 'Export Markdown (.md)',
                disabled: busy || !selectedRunId,
                onClick: () => void handleExportMd()
              },
              {
                id: 'export-json',
                label: 'Export JSON (.json)',
                disabled: busy || !selectedRunId,
                onClick: () => void handleExportJson()
              },
              {
                id: 'delete-run',
                label: 'Delete transcript & data…',
                variant: 'danger',
                separatorBefore: true,
                disabled: busy || !selectedRunId,
                onClick: () => void handleDelete()
              }
            ]}
          />
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="border border-border-subtle"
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
        <p className="shrink-0 py-2xs text-2xs text-action-danger" role="alert">
          {lastError}
        </p>
      ) : null}

      {!runMeta && !loading ? (
        <p className="p-md text-xs text-text-muted" data-testid="service-review-empty">
          End or interrupt a service run, then open Service Review to inspect evidence and notes.
          Opening Review does not mutate Preview or Live.
        </p>
      ) : loading ? (
        <p className="p-md text-xs text-text-muted" role="status">
          Loading review data…
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-xs pt-xs">
          <div className="shrink-0" data-testid="service-review-tabs">
            <Tabs
              variant="pill"
              activeId={activeSubTab}
              onChange={(id) => setActiveSubTab(id as 'overview' | 'facts' | 'speakers')}
              items={[
                { id: 'overview', label: 'Overview & Notes' },
                { id: 'facts', label: `Facts & Claims (${factOccurrences.length})` },
                { id: 'speakers', label: `Speakers (${speakerTurns.length})` }
              ]}
            />
          </div>

          {activeSubTab === 'overview' ? (
            <div className="flex min-h-0 flex-1 flex-col gap-xs @[640px]:flex-row">
              <div className="flex min-h-0 min-w-0 flex-[1.1] flex-col">
                <ServiceReviewTimeline
                  timelineSegments={timelineSegments}
                  topicOccurrences={topicOccurrences}
                  alignmentPairs={alignmentPairs}
                  selectedId={selection?.id ?? null}
                  onSelect={selectClaim}
                />
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col @[900px]:flex-row">
                <ServiceReviewNotes
                  noteCurrent={noteCurrent}
                  noteAccepted={noteAccepted}
                  selectedId={selection?.id ?? null}
                  busy={busy}
                  onSelect={selectClaim}
                  onAccept={() => void acceptNotes()}
                  onRequestNoteRegen={() => requestRerun('notes')}
                />
                <ServiceReviewEvidenceInspector
                  selection={selection}
                  transcriptSegments={transcriptSegments}
                  onClear={clearSelection}
                />
              </div>
            </div>
          ) : activeSubTab === 'facts' ? (
            <div className="flex min-h-0 flex-1 flex-col gap-xs @[640px]:flex-row">
              <div className="flex min-h-0 min-w-0 flex-[1.1] flex-col">
                <ServiceReviewCandidates
                  factOccurrences={factOccurrences}
                  selectedId={selection?.id ?? null}
                  busy={busy}
                  onSelect={selectClaim}
                  onConfirm={(id) => void confirmFact(id)}
                  onDismiss={(id) => void dismissFact(id)}
                />
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <ServiceReviewEvidenceInspector
                  selection={selection}
                  transcriptSegments={transcriptSegments}
                  onClear={clearSelection}
                />
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <ServiceReviewSpeakersPanel
                diarizationRun={diarizationRun}
                diarizationSummary={diarizationSummary}
                clusters={speakerClusters}
                turns={speakerTurns}
                participants={participants}
                assignments={assignments}
                suggestions={suggestions}
                persons={persons}
                playbackUri={speakerPlaybackUri}
                recordingOriginUs={speakerRecordingOriginUs}
                recordingSampleRate={speakerRecordingSampleRate}
                clockMappingSegments={speakerClockMappingSegments}
                selection={speakerSelection}
                busy={speakerBusy}
                error={speakerError}
                stalePreview={speakerStalePreview}
                canUndo={speakerUndoStack.length > 0}
                actions={{
                  onSelectSpeaker: selectSpeaker,
                  onAssignCluster: assignCluster,
                  onAssignTurn: assignTurn,
                  onAcceptSuggestion: acceptSpeakerSuggestion,
                  onRejectSuggestion: rejectSpeakerSuggestion,
                  onBulkAcceptSuggestions: bulkAcceptSpeakerSuggestions,
                  onSplitTurn: splitSpeakerTurn,
                  onMergeTurns: mergeSpeakerTurns,
                  onRelabelCluster: relabelSpeakerCluster,
                  onCorrectBoundary: correctSpeakerBoundary,
                  onCreateParticipant: createParticipant,
                  onCreatePerson: createSpeakerPerson,
                  onLinkParticipantToPerson: linkParticipantToPerson,
                  onUndo: undoSpeakerEdit,
                  onClearStalePreview: clearSpeakerStalePreview,
                  onClearError: clearSpeakerError
                }}
              />
            </div>
          )}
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
