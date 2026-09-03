import React, { useMemo } from 'react'
import type { RowComponentProps } from 'react-window'
import { VirtualList } from '../ui/VirtualList'
import { RecordKindBadge } from './RecordKindBadge'
import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { FactOccurrence } from '../../../../shared/serviceUnderstanding/facts/types'
import type { ReviewRecordKind } from '../../../../shared/serviceUnderstanding/review/recordKinds'
import { Button } from '../ui'

function factKind(occ: FactOccurrence): ReviewRecordKind {
  if (occ.status === 'CONFIRMED') return 'confirmed'
  if (occ.source === 'FACTUAL') return 'factual'
  return 'interpreted'
}

interface RowProps {
  items: FactOccurrence[]
  selectedId: string | null
  onSelect: (occ: FactOccurrence) => void
  onConfirm: (id: string) => void
  onDismiss: (id: string) => void
  busy: boolean
}

function FactRow({
  index,
  style,
  items,
  selectedId,
  onSelect,
  onConfirm,
  onDismiss,
  busy
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const occ = items[index]
  if (!occ) return null
  const selected = selectedId === occ.id
  return (
    <div style={style} className="px-2xs">
      <div
        className={[
          'flex h-[calc(100%-2px)] w-full items-center gap-2xs rounded-sm border px-2xs',
          selected
            ? 'border-action-primary bg-action-primary/10'
            : 'border-transparent hover:border-border-subtle'
        ].join(' ')}
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto min-w-0 flex-1 justify-start truncate px-0 text-left text-[10px] text-text-primary"
          data-testid={`review-fact-${occ.id}`}
          aria-pressed={selected}
          aria-label={`${occ.payload.label}, ${occ.kind}, ${occ.status}`}
          onClick={() => onSelect(occ)}
        >
          <span className="font-medium">{occ.payload.label}</span>
          <span className="ml-2xs text-text-muted">{occ.kind}</span>
        </Button>
        <RecordKindBadge kind={factKind(occ)} />
        {occ.status === 'PROPOSED' || occ.status === 'UNRESOLVED' ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="h-5 px-2xs text-[9px]"
              aria-label={`Confirm fact ${occ.payload.label}`}
              onClick={() => onConfirm(occ.id)}
            >
              Confirm
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="h-5 px-2xs text-[9px]"
              aria-label={`Dismiss fact ${occ.payload.label}`}
              onClick={() => onDismiss(occ.id)}
            >
              Dismiss
            </Button>
          </>
        ) : null}
      </div>
    </div>
  )
}

export interface ServiceReviewCandidatesProps {
  factOccurrences: FactOccurrence[]
  selectedId: string | null
  busy: boolean
  onSelect: (selection: ReviewSelection) => void
  onConfirm: (id: string) => void
  onDismiss: (id: string) => void
}

export function ServiceReviewCandidates({
  factOccurrences,
  selectedId,
  busy,
  onSelect,
  onConfirm,
  onDismiss
}: ServiceReviewCandidatesProps): React.ReactElement {
  const items = useMemo(() => factOccurrences, [factOccurrences])

  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-border-subtle"
      aria-label="Fact candidates"
      data-testid="service-review-candidates"
    >
      <header className="shrink-0 border-b border-border-subtle px-xs py-2xs">
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
          Candidates
        </h3>
        <p className="text-[9px] text-text-muted">{items.length} facts / quotes / actions</p>
      </header>
      <div className="min-h-0 flex-1">
        {items.length === 0 ? (
          <p className="p-xs text-[10px] text-text-muted">No fact candidates.</p>
        ) : (
          <VirtualList
            rowCount={items.length}
            rowHeight={32}
            rowProps={{
              items,
              selectedId,
              busy,
              onConfirm,
              onDismiss,
              onSelect: (occ: FactOccurrence) =>
                onSelect({
                  source: 'fact',
                  id: occ.id,
                  label: occ.payload.label,
                  evidenceIds: [...occ.evidence.segmentIds, ...occ.evidence.eventIds],
                  provenance: {
                    domain: 'facts',
                    kind: occ.kind,
                    status: occ.status,
                    source: occ.source,
                    configVersion: occ.configVersion
                  },
                  startServiceUs: occ.startServiceUs,
                  endServiceUs: occ.endServiceUs
                })
            }}
            rowComponent={FactRow}
            className="h-full w-full"
            defaultHeight={200}
          />
        )}
      </div>
    </section>
  )
}
