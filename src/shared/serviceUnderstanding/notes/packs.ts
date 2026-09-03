import type { ServiceNotesPolicy } from './policy'
import type {
  NoteFactOccurrence,
  NoteTimelineSegment,
  NoteTopicOccurrence,
  NoteTranscriptSegment
} from './types'

export interface NoteTipSnippet {
  segmentId: string
  text: string
  startServiceUs: number
  endServiceUs: number
}

export interface NoteEvidencePack {
  id: string
  level: 'CHUNK'
  startServiceUs: number
  endServiceUs: number
  phase: string | null
  /** Allowlisted evidence IDs: tip segments, topic occurrences, fact occurrences in range. */
  allowlistedEvidenceIds: string[]
  tipSnippets: NoteTipSnippet[]
  topicOccurrenceIds: string[]
  factOccurrenceIds: string[]
}

export interface BuildNoteEvidencePacksInput {
  timeline: readonly NoteTimelineSegment[]
  topics: readonly NoteTopicOccurrence[]
  facts: readonly NoteFactOccurrence[]
  tipSegments: readonly NoteTranscriptSegment[]
  policy: ServiceNotesPolicy
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

function tipUs(segment: NoteTranscriptSegment): { start: number; end: number } | null {
  if (segment.startServiceUs == null || segment.endServiceUs == null) return null
  if (segment.endServiceUs < segment.startServiceUs) return null
  return { start: segment.startServiceUs, end: segment.endServiceUs }
}

function truncateSnippet(text: string, maxChars: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= maxChars) return trimmed
  return trimmed.slice(0, maxChars)
}

interface WindowSpec {
  startServiceUs: number
  endServiceUs: number
  phase: string | null
  source: 'phase' | 'topic'
}

/**
 * Build bounded CHUNK evidence packs.
 * Never includes a full unbounded transcript — only short tip snippets in-window.
 */
export function buildNoteEvidencePacks(input: BuildNoteEvidencePacksInput): NoteEvidencePack[] {
  const { timeline, topics, facts, tipSegments, policy } = input
  const phaseSet = new Set<string>(policy.spokenTeachingPhases)
  const windows: WindowSpec[] = []

  for (const segment of timeline) {
    if (segment.kind !== 'PHASE') continue
    if (!segment.phase || !phaseSet.has(segment.phase)) continue
    const end = segment.endServiceUs ?? segment.startServiceUs
    if (end < segment.startServiceUs) continue
    let cursor = segment.startServiceUs
    while (cursor < end) {
      const windowEnd = Math.min(end, cursor + policy.maxChunkDurationUs)
      windows.push({
        startServiceUs: cursor,
        endServiceUs: windowEnd,
        phase: segment.phase,
        source: 'phase'
      })
      cursor = windowEnd
    }
  }

  // Topic occurrence ranges as additional bounded windows when not already covered.
  for (const topic of topics) {
    if (topic.endServiceUs < topic.startServiceUs) continue
    const covered = windows.some((w) =>
      overlaps(w.startServiceUs, w.endServiceUs, topic.startServiceUs, topic.endServiceUs)
    )
    if (covered) continue
    let cursor = topic.startServiceUs
    while (cursor < topic.endServiceUs) {
      const windowEnd = Math.min(topic.endServiceUs, cursor + policy.maxChunkDurationUs)
      windows.push({
        startServiceUs: cursor,
        endServiceUs: windowEnd,
        phase: null,
        source: 'topic'
      })
      cursor = windowEnd
    }
  }

  windows.sort((a, b) => a.startServiceUs - b.startServiceUs || a.endServiceUs - b.endServiceUs)

  return windows.map((window, index) => {
    const tipSnippets: NoteTipSnippet[] = []
    const tipIds: string[] = []
    for (const segment of tipSegments) {
      const us = tipUs(segment)
      if (!us) continue
      if (!overlaps(window.startServiceUs, window.endServiceUs, us.start, us.end)) continue
      tipIds.push(segment.id)
      tipSnippets.push({
        segmentId: segment.id,
        text: truncateSnippet(segment.text, policy.maxSnippetChars),
        startServiceUs: us.start,
        endServiceUs: us.end
      })
    }

    const topicOccurrenceIds = topics
      .filter((t) =>
        overlaps(window.startServiceUs, window.endServiceUs, t.startServiceUs, t.endServiceUs)
      )
      .map((t) => t.id)

    const factOccurrenceIds = facts
      .filter((f) =>
        overlaps(window.startServiceUs, window.endServiceUs, f.startServiceUs, f.endServiceUs)
      )
      .map((f) => f.id)

    const allowlistedEvidenceIds = [
      ...new Set([...tipIds, ...topicOccurrenceIds, ...factOccurrenceIds])
    ]

    return {
      id: `pack-chunk-${index}-${window.startServiceUs}-${window.endServiceUs}`,
      level: 'CHUNK' as const,
      startServiceUs: window.startServiceUs,
      endServiceUs: window.endServiceUs,
      phase: window.phase,
      allowlistedEvidenceIds,
      tipSnippets,
      topicOccurrenceIds,
      factOccurrenceIds
    }
  })
}
