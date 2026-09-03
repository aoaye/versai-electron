import React, { useMemo } from 'react'
import type { RowComponentProps } from 'react-window'
import { VirtualList } from '../ui/VirtualList'
import { Button } from '../ui'
import { RecordKindBadge } from './RecordKindBadge'
import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { ServiceTimelineSegment } from '../../../../shared/serviceUnderstanding/timeline/types'
import type { TopicOccurrence } from '../../../../shared/serviceUnderstanding/topic/types'
import type { AlignmentPair } from '../../../../shared/serviceUnderstanding/planActual/types'
import { buildTimelineTrackItems, type TimelineTrackItem } from './buildTimelineTrackItems'

function formatUs(us: number | null | undefined): string {
  if (us == null) return '—'
  const sec = Math.floor(us / 1_000_000)
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

interface RowProps {
  items: TimelineTrackItem[]
  selectedId: string | null
  onSelect: (item: TimelineTrackItem) => void
}

function TimelineRow({
  index,
  style,
  items,
  selectedId,
  onSelect
}: RowComponentProps<RowProps>): React.ReactElement | null {
  const item = items[index]
  if (!item) return null
  const selected = selectedId === item.id
  return (
    <div style={style} className="px-2xs">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid={`review-timeline-row-${item.id}`}
        aria-pressed={selected}
        aria-label={`${item.label}, ${item.kind}, ${formatUs(item.startServiceUs)} to ${formatUs(item.endServiceUs)}`}
        onClick={() => onSelect(item)}
        className={[
          'flex h-[calc(100%-2px)] w-full items-center justify-start gap-2xs rounded-sm border px-2xs text-left',
          selected
            ? 'border-action-primary bg-action-primary/10'
            : 'border-transparent hover:border-border-subtle hover:bg-background-elevated'
        ].join(' ')}
      >
        <span className="w-10 shrink-0 text-[9px] tabular-nums text-text-muted">
          {formatUs(item.startServiceUs)}
        </span>
        <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-text-primary">
          {item.label}
        </span>
        <RecordKindBadge kind={item.kind} />
      </Button>
    </div>
  )
}

export interface ServiceReviewTimelineProps {
  timelineSegments: ServiceTimelineSegment[]
  topicOccurrences: TopicOccurrence[]
  alignmentPairs: AlignmentPair[]
  selectedId: string | null
  onSelect: (selection: ReviewSelection) => void
}

export function ServiceReviewTimeline({
  timelineSegments,
  topicOccurrences,
  alignmentPairs,
  selectedId,
  onSelect
}: ServiceReviewTimelineProps): React.ReactElement {
  const items = useMemo(
    () => buildTimelineTrackItems({ timelineSegments, topicOccurrences, alignmentPairs }),
    [timelineSegments, topicOccurrences, alignmentPairs]
  )

  return (
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      aria-label="Service review timeline"
      data-testid="service-review-timeline"
    >
      <header className="shrink-0 border-b border-border-subtle px-xs py-2xs">
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
          Timeline
        </h3>
        <p className="text-[9px] text-text-muted">{items.length} phases / topics / pairs</p>
      </header>
      <div className="min-h-0 flex-1">
        {items.length === 0 ? (
          <p className="p-xs text-[10px] text-text-muted">No timeline data for this run.</p>
        ) : (
          <VirtualList
            rowCount={items.length}
            rowHeight={28}
            rowProps={{
              items,
              selectedId,
              onSelect: (item: TimelineTrackItem) =>
                onSelect({
                  source: item.source,
                  id: item.id,
                  label: item.label,
                  evidenceIds: item.evidenceIds,
                  provenance: item.provenance,
                  startServiceUs: item.startServiceUs,
                  endServiceUs: item.endServiceUs
                })
            }}
            rowComponent={TimelineRow}
            className="h-full w-full"
            defaultHeight={240}
          />
        )}
      </div>
    </section>
  )
}
