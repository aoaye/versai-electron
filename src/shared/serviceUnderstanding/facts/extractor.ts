import { materializeDisplayedOccurrences } from './displayed'
import { extractDecisionsAndActions } from './decisionsActions'
import { extractMentionedScriptures } from './mentions'
import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import { extractExactQuotes } from './quotes'
import type {
  FactOccurrence,
  FactParseReference,
  FactSourceEvent,
  FactTimelineSegment,
  FactTranscriptSegment
} from './types'

export interface ExtractFactOccurrencesInput {
  timelineSegments: readonly FactTimelineSegment[]
  events: readonly FactSourceEvent[]
  tipSegments: readonly FactTranscriptSegment[]
  parseReference?: FactParseReference
  policy?: Partial<FactExtractionPolicy>
}

/**
 * Combine factual displayed resources with interpreted mention/quote/decision candidates.
 * Structured extraction is host-gated (policy.structuredExtractionEnabled); this pure
 * function always runs the deterministic path only.
 */
export function extractFactOccurrences(input: ExtractFactOccurrencesInput): FactOccurrence[] {
  const policy = mergeFactPolicy(input.policy)

  const displayed = materializeDisplayedOccurrences(
    input.timelineSegments,
    input.events,
    policy,
    input.parseReference
  )

  const mentions = extractMentionedScriptures(
    input.tipSegments,
    displayed,
    input.parseReference,
    policy
  )

  const quotes = extractExactQuotes(input.tipSegments, policy)
  const decisionsActions = extractDecisionsAndActions(input.tipSegments, policy)

  const combined = [...displayed, ...mentions, ...quotes, ...decisionsActions]
  return combined
    .sort(
      (a, b) =>
        a.startServiceUs - b.startServiceUs ||
        a.kind.localeCompare(b.kind) ||
        a.id.localeCompare(b.id)
    )
    .map((o, i) => ({ ...o, sequence: i + 1 }))
}
