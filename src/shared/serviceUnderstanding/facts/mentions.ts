import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import {
  FACTS_CONFIG_VERSION,
  type FactOccurrence,
  type FactParseReference,
  type FactTranscriptSegment
} from './types'

/**
 * Book-like candidate spans: optional leading ordinal + book tokens + chapter(:verse).
 * Case-insensitive so ASR lowercase / ALL CAPS still reach parseReference.
 * Shared stays free of DB aliases — resolution via parseReference.
 */
const SCRIPTURE_CANDIDATE =
  /\b((?:\d\s+)?[A-Za-z]+(?:\s+[A-Za-z]+)?)\s+(\d{1,3}(?::\d{1,3}(?:\s*[-–—]\s*\d{1,3})?)?(?:\s*[-–—]\s*\d{1,3}(?::\d{1,3})?)?)\b/gi

function timesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
  slackUs = 5_000_000
): boolean {
  return aStart <= bEnd + slackUs && bStart <= aEnd + slackUs
}

function normalizeRefLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ')
}

function displayedCoversMention(
  displayed: readonly FactOccurrence[],
  canonicalIds: readonly string[],
  resourceId: string | null,
  mentionLabel: string,
  startUs: number,
  endUs: number
): boolean {
  const mentionNorm = normalizeRefLabel(mentionLabel)
  for (const d of displayed) {
    if (d.kind !== 'DISPLAYED_SCRIPTURE') continue
    if (!timesOverlap(d.startServiceUs, d.endServiceUs, startUs, endUs)) continue
    if (resourceId && d.payload.resourceId === resourceId) return true
    const displayedIds = d.payload.canonicalIds ?? []
    if (canonicalIds.length > 0 && displayedIds.some((id) => canonicalIds.includes(id))) {
      return true
    }
    // Book id recorded on display notes when title was parsed (book:JHN).
    if (resourceId && d.payload.notes === `book:${resourceId}`) return true
    const displayNorm = normalizeRefLabel(d.payload.label ?? '')
    if (displayNorm && mentionNorm && displayNorm === mentionNorm) return true
  }
  return false
}

/**
 * Deterministic scripture mention scan over tip transcript text.
 * Spans that parse → MENTIONED_SCRIPTURE PROPOSED with evidence.
 * Spans that fail → skipped (never confident fake refs). Callers may emit UNRESOLVED
 * when parseReference returns a soft failure with recoverable span metadata — default skip.
 * Deduplicates against displayed scriptures overlapping same time / canonical id.
 */
export function extractMentionedScriptures(
  tipSegments: readonly FactTranscriptSegment[],
  displayed: readonly FactOccurrence[],
  parseReference: FactParseReference | undefined,
  policyOverrides?: Partial<FactExtractionPolicy>
): FactOccurrence[] {
  const policy = mergeFactPolicy(policyOverrides)
  const out: FactOccurrence[] = []
  let seq = 0
  const seen = new Set<string>()

  for (const segment of tipSegments) {
    const text = segment.text
    if (!text) continue
    const startUs = segment.startServiceUs ?? 0
    const endUs = segment.endServiceUs ?? startUs
    SCRIPTURE_CANDIDATE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = SCRIPTURE_CANDIDATE.exec(text)) !== null) {
      const spanText = match[0]
      const charStart = match.index
      const charEnd = charStart + spanText.length
      if (!parseReference) {
        // Without a parser we cannot confidently resolve — emit UNRESOLVED, not a fake fact.
        seq += 1
        const id = `mention-unresolved-${seq}-${segment.id}-${charStart}`
        if (seen.has(id)) continue
        seen.add(id)
        out.push({
          id,
          sequence: seq,
          kind: 'MENTIONED_SCRIPTURE',
          status: 'UNRESOLVED',
          source: 'INTERPRETED',
          startServiceUs: startUs,
          endServiceUs: endUs,
          confidence: 0,
          payload: {
            label: spanText,
            resourceId: null,
            canonicalIds: [],
            quoteText: null,
            notes: 'no_parse_reference'
          },
          evidence: {
            segmentIds: [segment.id],
            charStart,
            charEnd,
            eventIds: []
          },
          configVersion: policy.configVersion || FACTS_CONFIG_VERSION
        })
        continue
      }

      const parsed = parseReference(spanText)
      if (!parsed.ok) {
        // Unresolvable — do not enter notes as a fact; skip (reject).
        continue
      }

      const canonicalIds = parsed.value.canonicalIds ?? []
      const bookId = parsed.value.bookId
      const resourceId = bookId
      const label = parsed.value.label?.trim() || spanText

      if (displayedCoversMention(displayed, canonicalIds, resourceId, label, startUs, endUs)) {
        continue
      }

      const dedupeKey = `${resourceId ?? label}:${canonicalIds.join(',')}:${segment.id}:${charStart}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)

      seq += 1
      out.push({
        id: `mention-${seq}-${segment.id}-${charStart}`,
        sequence: seq,
        kind: 'MENTIONED_SCRIPTURE',
        status: 'PROPOSED',
        source: 'INTERPRETED',
        startServiceUs: startUs,
        endServiceUs: endUs,
        confidence: policy.mentionConfidence,
        payload: {
          label,
          resourceId,
          canonicalIds,
          quoteText: null,
          notes: null
        },
        evidence: {
          segmentIds: [segment.id],
          charStart,
          charEnd,
          eventIds: []
        },
        configVersion: policy.configVersion || FACTS_CONFIG_VERSION
      })
    }
  }

  return out
}
