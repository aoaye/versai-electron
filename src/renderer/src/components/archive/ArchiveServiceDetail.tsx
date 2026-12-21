import { useDiagnosticsMode } from '../../hooks/useDiagnosticsMode'
import React, { useCallback, useMemo, useState } from 'react'
import { ReviewTranscript } from './ReviewTranscript'
import { Input, Button, useToast } from '../ui'
import { PANE_DENSITY_CLASS } from '../workspace/paneDensity'
import { RecordKindBadge } from '../serviceReview/RecordKindBadge'
import { ServiceReviewTimeline } from '../serviceReview/ServiceReviewTimeline'
import { ServiceReviewCandidates } from '../serviceReview/ServiceReviewCandidates'
import { ServiceReviewEvidenceInspector } from '../serviceReview/ServiceReviewEvidenceInspector'
import { ServiceReviewSpeakersPanel } from '../serviceReview/ServiceReviewSpeakersPanel'
import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { VersaiServiceArchiveServiceDetail } from '../../../../shared/ipc/versaiApi'
import type { ArchivedServiceSummary, ArchiveSearchHit } from '../../../../shared/serviceArchive'
import { useArchiveStore } from '../../stores/archiveStore'
import {
  ARCHIVE_LIFECYCLE_LABEL,
  ARCHIVE_RETENTION_LABEL,
  ARCHIVE_SOURCE_KEY_LABEL,
  archiveServiceTitle,
  formatArchiveDate,
  formatArchiveDateTime
} from './labels'
import { isArchiveSourceKey } from '../../../../shared/serviceArchive'
import { useArchiveDetailData } from './useArchiveDetailData'

export interface ArchiveServiceDetailProps {
  detail: VersaiServiceArchiveServiceDetail | null
  loading: boolean
  error: string | null
  selectedHit: ArchiveSearchHit | null
  onBack?: () => void
  onRequestDelete: (summary: ArchivedServiceSummary) => void
  onRequestExportMd: (summary: ArchivedServiceSummary) => void
  onRequestExportJson: (summary: ArchivedServiceSummary) => void
  onRequestReindex: (summary: ArchivedServiceSummary) => void
}

/**
 * Deterministic selection derived from a search hit. Prefer `sourceRecordId`
 * (Epic 38 row id) over `chunkId` so timeline/candidates/evidence can match;
 * ingest rarely embeds `evidenceRef` in chunk metadata.
 */
function selectionFromHit(hit: ArchiveSearchHit): ReviewSelection {
  const source = sourceKeyToReviewSource(hit.sourceKey)
  const recordId = hit.sourceRecordId
  const evidenceIds = [
    ...(hit.evidenceRef?.id ? [hit.evidenceRef.id] : []),
    ...(recordId && recordId !== hit.evidenceRef?.id ? [recordId] : [])
  ]
  const provenance: Record<string, string> = {
    generation: hit.generationId,
    model: hit.modelId,
    sourceKey: hit.sourceKey,
    sourceRecord: hit.sourceRecordId,
    chunkId: hit.chunkId
  }
  if (hit.evidenceRef?.dataLevel) provenance.dataLevel = hit.evidenceRef.dataLevel
  if (hit.evidenceRef?.analysisRunId) provenance.analysisRun = hit.evidenceRef.analysisRunId
  return {
    source,
    id: recordId || hit.chunkId,
    label: hit.snippet.length > 96 ? `${hit.snippet.slice(0, 96)}…` : hit.snippet,
    evidenceIds,
    provenance,
    startServiceUs: null,
    endServiceUs: null
  }
}

function sourceKeyToReviewSource(sourceKey: string): ReviewSelection['source'] {
  switch (sourceKey) {
    case 'transcript':
      return 'transcript'
    case 'topics':
      return 'topic'
    case 'facts':
      return 'fact'
    case 'notes':
      return 'note'
    case 'timelines':
      return 'timeline'
    case 'plans':
      return 'alignment'
    default:
      return 'transcript'
  }
}

export function ArchiveServiceDetail({
  detail,
  loading,
  error,
  selectedHit,
  onBack,
  onRequestDelete,
  onRequestExportMd,
  onRequestExportJson,
  onRequestReindex
}: ArchiveServiceDetailProps): React.ReactElement {
  const diagnostics = useDiagnosticsMode()
  const [compare, setCompare] = useState(false)
  const { toast } = useToast()
  const summary = detail?.summary ?? null
  const runId = summary?.serviceRunId ?? null
  const { data, loading: dataLoading, error: dataError, reload } = useArchiveDetailData(runId)
  // Key manual timeline/candidate picks to the current hit+run so a later search
  // hit automatically drops the sticky manual selection without an effect.
  const selectionEpoch = `${runId ?? ''}:${selectedHit?.chunkId ?? ''}`
  const [manual, setManual] = useState<{
    epoch: string
    selection: ReviewSelection | null
  }>({ epoch: selectionEpoch, selection: null })
  const manualSelection = manual.epoch === selectionEpoch ? manual.selection : null

  const hitSelection = useMemo(
    () => (selectedHit ? selectionFromHit(selectedHit) : null),
    [selectedHit]
  )
  const activeSelection = manualSelection ?? hitSelection

  const handleSelect = useCallback(
    (selection: ReviewSelection | null) => setManual({ epoch: selectionEpoch, selection }),
    [selectionEpoch]
  )

  const handleClearSelection = useCallback(
    () => setManual({ epoch: selectionEpoch, selection: null }),
    [selectionEpoch]
  )

  if (!summary) {
    return (
      <section
        className={`flex min-h-0 flex-1 flex-col items-center justify-center gap-2xs ${PANE_DENSITY_CLASS.padding}`}
        data-testid="archive-detail-empty"
      >
        {loading ? (
          <p className="text-[11px] text-text-muted">Loading archived service…</p>
        ) : error ? (
          <p className="text-[11px] text-action-danger" role="alert">
            {error}
          </p>
        ) : (
          <p className="text-[11px] text-text-muted">
            Select an archived service or a search hit to inspect its evidence, notes, and
            retention.
          </p>
        )}
      </section>
    )
  }

  const evidenceCount = detail?.archive.evidenceRefs.length ?? 0
  const cascadeTargets = data?.transcriptSession
    ? 'transcript session · derived analysis'
    : 'derived analysis only'

  return (
    <section
      className={`min-h-0 flex-1 overflow-y-auto ${PANE_DENSITY_CLASS.padding}`}
      data-testid="archive-detail"
      aria-label={`Archive detail for ${archiveServiceTitle(summary)}`}
    >
      <header className="shrink-0 border-b border-border-subtle pb-2xs">
        <nav
          aria-label="Archive breadcrumb"
          className="mb-[2px] flex items-center gap-[4px] text-[9px] uppercase tracking-wide text-text-muted"
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="h-auto rounded-sm px-[2px] py-0 text-[9px] uppercase tracking-wide text-text-muted hover:bg-transparent hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary/70"
            data-testid="archive-detail-back"
            aria-label="Back to archive browse"
          >
            Archive
          </Button>
          <span aria-hidden>/</span>
          <span className="truncate text-text-secondary">{archiveServiceTitle(summary)}</span>
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-xs">
          <div className="min-w-0 flex-1">
            <Input
              aria-label="Service name"
              key={summary.serviceRunId + summary.title}
              maxLength={200}
              defaultValue={archiveServiceTitle(summary)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  e.currentTarget.value = archiveServiceTitle(summary)
                  e.currentTarget.blur()
                }
              }}
              onBlur={async (e) => {
                const field = e.currentTarget
                const title = field.value.trim()
                if (title === archiveServiceTitle(summary)) return
                if (
                  !title ||
                  !(await window.api.serviceArchive.rename(summary.serviceRunId, title)).data
                ) {
                  field.value = archiveServiceTitle(summary)
                  toast('Could not rename this service.', 'danger')
                  return
                }
                await useArchiveStore.getState().refreshBrowse()
                if (useArchiveStore.getState().selectedServiceRunId === runId)
                  await useArchiveStore.getState().selectService(runId)
              }}
            />
            <p className="mt-[2px] flex flex-wrap items-center gap-xs text-[9px] text-text-muted">
              <span>
                Started:{' '}
                <span className="tabular-nums">{formatArchiveDateTime(summary.startedAt)}</span>
              </span>
              <span>
                Ended:{' '}
                <span className="tabular-nums">{formatArchiveDateTime(summary.endedAt)}</span>
              </span>
              <span>Retention: {ARCHIVE_RETENTION_LABEL[summary.retentionMode]}</span>
              <span>Lifecycle: {ARCHIVE_LIFECYCLE_LABEL[summary.lifecycleState]}</span>
              {diagnostics && <span>Deletion gen: {summary.deletionGeneration}</span>}
              {summary.tombstonedAt ? (
                <span className="text-action-warning">
                  Tombstoned {formatArchiveDate(summary.tombstonedAt)}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2xs">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px]"
              onClick={reload}
              aria-label="Reload archive detail"
              data-testid="archive-detail-reload"
            >
              Reload
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px]"
              onClick={() => onRequestExportMd(summary)}
              aria-label="Export notes as Markdown"
              data-testid="archive-detail-export-md"
              disabled={!summary.mayExport}
            >
              Export MD
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px]"
              onClick={() => onRequestExportJson(summary)}
              aria-label="Export notes as JSON"
              data-testid="archive-detail-export-json"
              disabled={!summary.mayExport}
            >
              Export JSON
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px]"
              onClick={() => onRequestReindex(summary)}
              aria-label="Enqueue reindex for this service"
              data-testid="archive-detail-reindex"
            >
              Reindex…
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 text-[9px] text-action-danger"
              onClick={() => onRequestDelete(summary)}
              aria-label="Delete transcript and derived data for this service"
              data-testid="archive-detail-delete"
            >
              Delete…
            </Button>
            <SaveQueryButton />
          </div>
        </div>
      </header>

      {selectedHit ? (
        <div
          className="mt-2xs shrink-0 rounded-sm border border-action-primary/40 bg-action-primary/5 px-xs py-2xs text-[10px] text-text-primary"
          data-testid="archive-detail-hit-context"
        >
          <div className="flex flex-wrap items-center gap-2xs">
            <RecordKindBadge
              kind={selectedHit.evidenceRef?.kind === 'note_version' ? 'synthesized' : 'factual'}
            />
            <span className="text-[9px] font-semibold uppercase tracking-wide text-text-secondary">
              {isArchiveSourceKey(selectedHit.sourceKey)
                ? ARCHIVE_SOURCE_KEY_LABEL[
                    selectedHit.sourceKey as keyof typeof ARCHIVE_SOURCE_KEY_LABEL
                  ]
                : selectedHit.sourceKey}
            </span>
            <span className="text-[9px] text-text-muted">
              Deletion gen at query: {selectedHit.deletionGeneration}
            </span>
          </div>
          <p className="mt-[3px] line-clamp-3 text-[10px] leading-snug text-text-secondary">
            {selectedHit.snippet}
          </p>
        </div>
      ) : null}

      {dataError ? (
        <p
          className="mt-2xs shrink-0 text-[10px] text-action-danger"
          role="alert"
          data-testid="archive-detail-data-error"
        >
          {dataError}
        </p>
      ) : null}

      {dataLoading ? (
        <p
          className="mt-2xs shrink-0 text-[10px] text-text-muted"
          role="status"
          data-testid="archive-detail-loading"
        >
          Loading archive detail…
        </p>
      ) : null}

      {data && runId && (
        <ReviewTranscript
          key={runId}
          runId={runId}
          mayExport={summary.mayExport}
          data={data}
          onTranscriptReload={reload}
        />
      )}
      <Button size="xs" variant="ghost" aria-pressed={compare} onClick={() => setCompare(!compare)}>
        Compare to agenda
      </Button>
      <div className="mt-2xs grid min-w-0 items-start @[720px]:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0">
          {data ? (
            <>
              <ServiceReviewTimeline
                fitContent
                timelineSegments={data.timelineSegments}
                topicOccurrences={data.topicOccurrences}
                alignmentPairs={compare ? data.alignmentPairs : []}
                selectedId={activeSelection?.id ?? null}
                onSelect={handleSelect}
              />
              <ServiceReviewCandidates
                fitContent
                factOccurrences={data.factOccurrences}
                selectedId={activeSelection?.id ?? null}
                busy={false}
                onSelect={handleSelect}
                onConfirm={() => undefined}
                onDismiss={() => undefined}
              />
            </>
          ) : null}
        </div>
        <div className="min-w-0">
          <ServiceReviewEvidenceInspector
            selection={activeSelection}
            transcriptSegments={data?.transcriptSegments ?? []}
            onClear={handleClearSelection}
          />
          {data?.speakerBundle ? (
            <ServiceReviewSpeakersPanel
              diarizationRun={data.speakerBundle.diarizationRun}
              diarizationSummary={data.speakerBundle.diarizationSummary}
              clusters={data.speakerBundle.clusters}
              turns={data.speakerBundle.turns}
              participants={data.speakerBundle.participants}
              assignments={data.speakerBundle.assignments}
              suggestions={data.speakerBundle.suggestions}
              persons={data.speakerBundle.persons}
              playbackUri={data.speakerBundle.playbackUri}
              recordingOriginUs={data.speakerBundle.recordingOriginUs ?? null}
              recordingSampleRate={data.speakerBundle.recordingSampleRate ?? null}
              clockMappingSegments={data.speakerBundle.clockMappingSegments}
              selection={null}
              busy={false}
              error={null}
              stalePreview={null}
              canUndo={false}
            />
          ) : null}
        </div>
      </div>

      {diagnostics && (
        <footer
          className="mt-2xs shrink-0 border-t border-border-subtle pt-2xs text-[9px] text-text-muted"
          aria-label="Archive metadata"
        >
          Evidence refs: {evidenceCount} · Cascade on delete: {cascadeTargets}
        </footer>
      )}
    </section>
  )
}

function SaveQueryButton(): React.ReactElement {
  const openDialog = useArchiveStore((s) => s.openSavedQueryDialog)
  const hasSearchText = useArchiveStore((s) => s.searchText.trim().length > 0)
  const filters = useArchiveStore((s) => s.searchFilters)
  const hasFilters =
    filters.sourceKeys.length > 0 || Boolean(filters.dateFrom) || Boolean(filters.dateTo)
  const disabled = !hasSearchText && !hasFilters
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-6 text-[9px]"
      disabled={disabled}
      onClick={openDialog}
      aria-label="Save current archive search as a saved query"
      data-testid="archive-detail-save-query"
      title={
        disabled
          ? 'Enter a search or select filters first.'
          : 'Save the current search text + filters.'
      }
    >
      Save query…
    </Button>
  )
}
