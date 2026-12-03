import type { ReviewSelection } from '../../stores/serviceReviewStore'
import type { ReviewRecordKind } from '../../../../shared/serviceUnderstanding/review/recordKinds'
import type { ServiceTimelineSegment } from '../../../../shared/serviceUnderstanding/timeline/types'
import type { TopicOccurrence } from '../../../../shared/serviceUnderstanding/topic/types'
import type { AlignmentPair } from '../../../../shared/serviceUnderstanding/planActual/types'

export interface TimelineTrackItem {
  id: string
  source: ReviewSelection['source']
  label: string
  kind: ReviewRecordKind
  evidenceIds: string[]
  provenance: Record<string, string>
  startServiceUs: number | null
  endServiceUs: number | null
}

const ALIGNMENT_OBSERVATION_LABELS: Record<string, string> = {
  matched: 'On Plan',
  added: 'Added Live',
  repeated: 'Repeated',
  skipped: 'Skipped',
  reordered: 'Reordered'
}

function formatOperatorLabel(raw: string): string {
  const cleaned = raw.trim().replace(/_/g, ' ')
  if (!cleaned) return 'Event'
  return cleaned
    .replace(/\b[a-zA-Z]/g, (ch) => ch.toUpperCase())
    .replace(/\B[A-Z]+/g, (rest) => rest.toLowerCase())
}

export function buildTimelineTrackItems(input: {
  timelineSegments: ServiceTimelineSegment[]
  topicOccurrences: TopicOccurrence[]
  alignmentPairs: AlignmentPair[]
}): TimelineTrackItem[] {
  const items: TimelineTrackItem[] = []
  for (const seg of input.timelineSegments) {
    items.push({
      id: seg.id,
      source: 'timeline',
      label: formatOperatorLabel(seg.phase ?? seg.kind),
      kind: 'factual',
      evidenceIds: seg.evidenceEventIds,
      provenance: {
        domain: 'timeline',
        segmentKind: seg.kind,
        configVersion: seg.configVersion
      },
      startServiceUs: seg.startServiceUs,
      endServiceUs: seg.endServiceUs
    })
  }
  for (const topic of input.topicOccurrences) {
    items.push({
      id: topic.id,
      source: 'topic',
      label: formatOperatorLabel(topic.taxonomyId),
      kind: 'interpreted',
      evidenceIds: topic.evidence.evidenceSegmentIds,
      provenance: {
        domain: 'topics',
        taxonomyId: topic.taxonomyId,
        configVersion: topic.configVersion
      },
      startServiceUs: topic.startServiceUs,
      endServiceUs: topic.endServiceUs
    })
  }
  for (const pair of input.alignmentPairs) {
    items.push({
      id: pair.id,
      source: 'alignment',
      label: ALIGNMENT_OBSERVATION_LABELS[pair.observation] ?? `Plan ${pair.observation}`,
      kind: 'interpreted',
      evidenceIds: pair.actualOccurrenceId ? [pair.actualOccurrenceId] : [],
      provenance: {
        domain: 'planAlignment',
        observation: pair.observation,
        matchBasis: pair.evidence.matchBasis,
        plannedItemId: pair.plannedItemId ?? '',
        actualOccurrenceId: pair.actualOccurrenceId ?? ''
      },
      startServiceUs: null,
      endServiceUs: null
    })
  }
  items.sort((a, b) => (a.startServiceUs ?? 0) - (b.startServiceUs ?? 0))
  return items
}
