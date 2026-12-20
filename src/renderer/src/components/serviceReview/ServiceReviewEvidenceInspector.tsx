import { useDiagnosticsMode } from '../../hooks/useDiagnosticsMode'
import React, { useMemo } from 'react'
import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { TranscriptSegment } from '../../../../shared/serviceTranscript'
import { useSettingsStore } from '../../stores/settingsStore'
import { RecordKindBadge } from './RecordKindBadge'
import { Button } from '../ui'

export interface ServiceReviewEvidenceInspectorProps {
  selection: ReviewSelection | null
  transcriptSegments: TranscriptSegment[]
  onClear: () => void
}

export function ServiceReviewEvidenceInspector({
  selection,
  transcriptSegments,
  onClear
}: ServiceReviewEvidenceInspectorProps): React.ReactElement {
  const diagnostics = useDiagnosticsMode()
  const advancedMode = useSettingsStore((s) => Boolean(s.advancedMode))
  const evidenceSegments = useMemo(() => {
    if (!selection || selection.evidenceIds.length === 0) return []
    const idSet = new Set(selection.evidenceIds)
    return transcriptSegments.filter(
      (seg) =>
        idSet.has(seg.id) || (seg.supersedesSegmentId != null && idSet.has(seg.supersedesSegmentId))
    )
  }, [selection, transcriptSegments])

  return (
    <section
      className="flex min-h-0 min-w-0 flex-col border-t border-border-subtle @[640px]:border-l @[640px]:border-t-0"
      aria-label="Evidence inspector"
      data-testid="service-review-evidence"
    >
      <header className="flex items-center justify-between gap-2xs border-b border-border-subtle px-xs py-2xs">
        <div>
          <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
            Evidence
          </h3>
          <p className="text-[9px] text-text-muted">
            {selection ? selection.label : 'Select a phase, topic, fact, or note claim'}
          </p>
        </div>
        {selection ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 text-[10px] text-text-secondary hover:text-text-primary"
            onClick={onClear}
            aria-label="Clear evidence selection"
            data-testid="service-review-clear-selection"
          >
            Clear
          </Button>
        ) : null}
      </header>

      {!selection ? (
        <p className="p-xs text-[10px] text-text-muted">No claim selected.</p>
      ) : (
        <div className="min-h-0 flex-1 space-y-2xs overflow-auto p-xs" tabIndex={0}>
          <div className="flex flex-wrap items-center gap-2xs">
            <RecordKindBadge
              kind={
                selection.source === 'timeline' || selection.source === 'transcript'
                  ? 'factual'
                  : selection.source === 'note'
                    ? 'synthesized'
                    : 'interpreted'
              }
            />
            <span className="text-[10px] font-medium text-text-primary">{selection.label}</span>
          </div>

          {diagnostics && (
            <details
              open={advancedMode}
              className="rounded-sm border border-border-subtle bg-background-elevated p-2xs"
              data-testid="service-review-provenance"
              aria-label="Technical provenance details"
            >
              <summary className="cursor-pointer select-none text-[9px] font-bold uppercase text-text-muted">
                Technical Details
              </summary>
              <dl className="mt-2xs grid grid-cols-[auto_1fr] gap-x-xs gap-y-[2px] text-[9px]">
                {Object.entries(selection.provenance).map(([key, value]) => (
                  <React.Fragment key={key}>
                    <dt className="text-text-muted">{key}</dt>
                    <dd className="truncate text-text-secondary">{value || '—'}</dd>
                  </React.Fragment>
                ))}
                <dt className="text-text-muted">evidenceIds</dt>
                <dd className="truncate text-text-secondary">
                  {selection.evidenceIds.length > 0 ? selection.evidenceIds.join(', ') : '—'}
                </dd>
              </dl>
            </details>
          )}

          <div>
            <p className="mb-2xs text-[9px] font-bold uppercase text-text-muted">
              Transcript evidence
            </p>
            {evidenceSegments.length === 0 ? (
              <p className="text-[10px] text-text-muted">
                {selection.evidenceIds.length === 0
                  ? 'No supporting excerpt available.'
                  : 'No retained transcript excerpt for this item.'}
              </p>
            ) : (
              <ul className="space-y-2xs" data-testid="service-review-evidence-segments">
                {evidenceSegments.map((seg) => (
                  <li
                    key={seg.id}
                    className="rounded-sm border border-border-subtle px-2xs py-2xs text-[10px] text-text-primary"
                  >
                    <span className="mr-2xs text-[9px] text-text-muted">{seg.id.slice(0, 8)}</span>
                    {seg.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
