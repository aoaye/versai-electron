import React, { useMemo, useState } from 'react'
import { CaretDown, CaretRight } from '@phosphor-icons/react'
import type { RowComponentProps } from 'react-window'
import { VirtualList } from '../ui/VirtualList'
import { RecordKindBadge } from './RecordKindBadge'
import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { ScriptureTriggerSource } from '../../../../shared/serviceEvents'
import type { FactOccurrence } from '../../../../shared/serviceUnderstanding/facts/types'
import type { ReviewRecordKind } from '../../../../shared/serviceUnderstanding/review/recordKinds'
import { formatServiceUs as formatUs } from '../../../../shared/timeFormat'
import { Button } from '../ui'
import { groupFactOccurrences } from './groupFactOccurrences'

function factKind(occ: FactOccurrence): ReviewRecordKind {
  if (occ.status === 'CONFIRMED') return 'confirmed'
  if (occ.source === 'FACTUAL') return 'factual'
  return 'interpreted'
}

const TRIGGER_SOURCE_LABELS: Record<ScriptureTriggerSource, string> = {
  live_suggestion: 'Live Suggestion',
  manual_search: 'Manual Search',
  planned_agenda: 'On Plan'
}

function toSelection(occ: FactOccurrence): ReviewSelection {
  return {
    source: 'fact',
    id: occ.id,
    label: occ.payload.label,
    evidenceIds: [...occ.evidence.segmentIds, ...occ.evidence.eventIds],
    provenance: {
      domain: 'facts',
      kind: occ.kind,
      status: occ.status,
      source: occ.source,
      ...(occ.payload.triggerSource ? { triggerSource: occ.payload.triggerSource } : {}),
      configVersion: occ.configVersion
    },
    startServiceUs: occ.startServiceUs,
    endServiceUs: occ.endServiceUs
  }
}

type FlatCandidateRow =
  | {
      rowKind: 'single'
      id: string
      occ: FactOccurrence
      indented?: boolean
    }
  | {
      rowKind: 'group'
      id: string
      groupKind: 'song' | 'scripture'
      label: string
      children: FactOccurrence[]
      triggerSource?: ScriptureTriggerSource
      expanded: boolean
    }

interface RowProps {
  items: FlatCandidateRow[]
  selectedId: string | null
  onToggleGroup: (groupId: string) => void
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
  onToggleGroup,
  onSelect,
  onConfirm,
  onDismiss,
  busy
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const row = items[index]
  if (!row) return null

  if (row.rowKind === 'group') {
    const first = row.children[0]!
    const selected = row.children.some((c) => c.id === selectedId)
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
            className="h-5 w-5 shrink-0 px-0 text-text-muted"
            aria-expanded={row.expanded}
            aria-label={`${row.expanded ? 'Collapse' : 'Expand'} ${row.label}`}
            data-testid={`review-fact-group-toggle-${row.id}`}
            onClick={() => onToggleGroup(row.id)}
          >
            {row.expanded ? <CaretDown size={11} /> : <CaretRight size={11} />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-auto min-w-0 flex-1 justify-start truncate px-0 text-left text-[10px] text-text-primary"
            data-testid={`review-fact-group-${row.id}`}
            aria-pressed={selected}
            onClick={() => {
              onToggleGroup(row.id)
              onSelect(first)
            }}
          >
            <span className="font-medium">{row.label}</span>
          </Button>
          {row.triggerSource ? (
            <span
              className="rounded-sm border border-border-subtle bg-background-elevated px-2xs py-[1px] text-[9px] font-medium text-text-secondary"
              data-testid="scripture-trigger-badge"
            >
              {TRIGGER_SOURCE_LABELS[row.triggerSource]}
            </span>
          ) : null}
          <RecordKindBadge kind={factKind(first)} />
        </div>
      </div>
    )
  }

  const occ = row.occ
  const selected = selectedId === occ.id
  return (
    <div style={style} className={row.indented ? 'pl-md pr-2xs' : 'px-2xs'}>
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
          {row.indented ? (
            <span className="ml-2xs text-[9px] tabular-nums text-text-muted">
              {formatUs(occ.startServiceUs)}
            </span>
          ) : (
            <span className="ml-2xs text-text-muted">{occ.kind}</span>
          )}
        </Button>
        {occ.kind === 'DISPLAYED_SCRIPTURE' && occ.payload.triggerSource ? (
          <span
            className="rounded-sm border border-border-subtle bg-background-elevated px-2xs py-[1px] text-[9px] font-medium text-text-secondary"
            data-testid="scripture-trigger-badge"
          >
            {TRIGGER_SOURCE_LABELS[occ.payload.triggerSource]}
          </span>
        ) : null}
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
  fitContent?: boolean
  factOccurrences: FactOccurrence[]
  selectedId: string | null
  busy: boolean
  onSelect: (selection: ReviewSelection) => void
  onConfirm: (id: string) => void
  onDismiss: (id: string) => void
}

export function ServiceReviewCandidates({
  fitContent = false,
  factOccurrences,
  selectedId,
  busy,
  onSelect,
  onConfirm,
  onDismiss
}: ServiceReviewCandidatesProps): React.ReactElement {
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({})
  const grouped = useMemo(() => groupFactOccurrences(factOccurrences), [factOccurrences])

  const flatRows = useMemo<FlatCandidateRow[]>(() => {
    const rows: FlatCandidateRow[] = []
    for (const entry of grouped) {
      if (entry.type === 'single') {
        rows.push({ rowKind: 'single', id: entry.id, occ: entry.occurrence })
      } else {
        const expanded = Boolean(expandedGroupIds[entry.id])
        rows.push({
          rowKind: 'group',
          id: entry.id,
          groupKind: entry.groupKind,
          label: entry.label,
          children: entry.children,
          triggerSource: entry.triggerSource,
          expanded
        })
        if (expanded) {
          for (const child of entry.children) {
            rows.push({ rowKind: 'single', id: child.id, occ: child, indented: true })
          }
        }
      }
    }
    return rows
  }, [grouped, expandedGroupIds])

  const handleToggleGroup = (groupId: string): void => {
    setExpandedGroupIds((prev) => ({ ...prev, [groupId]: !prev[groupId] }))
  }

  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-border-subtle"
      aria-label="Fact candidates"
      data-testid="service-review-candidates"
    >
      <header className="shrink-0 border-b border-border-subtle px-xs py-2xs">
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
          Songs, Scriptures &amp; Claims
        </h3>
        <p className="text-[9px] text-text-muted">{grouped.length} items</p>
      </header>
      <div className="min-h-0 flex-1">
        {flatRows.length === 0 ? (
          <p className="p-xs text-[10px] text-text-muted">No items recorded.</p>
        ) : (
          <VirtualList
            rowCount={flatRows.length}
            rowHeight={32}
            rowProps={{
              items: flatRows,
              selectedId,
              busy,
              onToggleGroup: handleToggleGroup,
              onConfirm,
              onDismiss,
              onSelect: (occ: FactOccurrence) => onSelect(toSelection(occ))
            }}
            rowComponent={FactRow}
            className="h-full w-full"
            style={fitContent ? { height: Math.min(flatRows.length, 8) * 32 } : undefined}
            defaultHeight={200}
          />
        )}
      </div>
    </section>
  )
}
