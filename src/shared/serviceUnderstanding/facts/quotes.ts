import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import { FACTS_CONFIG_VERSION, type FactOccurrence, type FactTranscriptSegment } from './types'

/** Straight and curly double-quoted spans. */
const QUOTE_PATTERNS = [/"([^"\n]{1,500})"/g, /“([^”\n]{1,500})”/g]

/**
 * Detect exact-quote candidates. Quote text is copied byte-for-byte from the
 * transcript segment (including surrounding quote characters stripped for payload.quoteText
 * but verified as a contiguous substring of the segment text).
 * Rejects candidates whose quoteText is not found in the segment.
 */
export function extractExactQuotes(
  tipSegments: readonly FactTranscriptSegment[],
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

    for (const pattern of QUOTE_PATTERNS) {
      pattern.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = pattern.exec(text)) !== null) {
        const fullMatch = match[0]
        const inner = match[1] ?? ''
        if (inner.length < policy.minQuoteLength || inner.length > policy.maxQuoteLength) {
          continue
        }
        // Conservation: inner must appear as substring of segment; fullMatch must too.
        if (!text.includes(inner) || !text.includes(fullMatch)) {
          continue
        }
        const charStart = match.index
        const charEnd = charStart + fullMatch.length
        // Byte-equivalent copy from retained transcript — never rewrite.
        const exactInner = text.slice(
          charStart + (fullMatch[0] === '"' || fullMatch[0] === '“' ? 1 : 0),
          charEnd - (fullMatch.endsWith('"') || fullMatch.endsWith('”') ? 1 : 0)
        )
        if (exactInner !== inner || !text.includes(exactInner)) {
          continue
        }

        const dedupeKey = `${segment.id}:${charStart}:${exactInner}`
        if (seen.has(dedupeKey)) continue
        seen.add(dedupeKey)

        seq += 1
        out.push({
          id: `quote-${seq}-${segment.id}-${charStart}`,
          sequence: seq,
          kind: 'EXACT_QUOTE',
          status: 'PROPOSED',
          source: 'INTERPRETED',
          startServiceUs: startUs,
          endServiceUs: endUs,
          confidence: policy.quoteConfidence,
          payload: {
            label: exactInner.length > 80 ? `${exactInner.slice(0, 77)}...` : exactInner,
            resourceId: null,
            canonicalIds: [],
            quoteText: exactInner,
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
  }

  return out
}

/**
 * Verify quoteText is a contiguous substring of the joined evidence segment texts.
 * Used by structured-generation validators and tests.
 */
export function quoteConservedInSegments(
  quoteText: string,
  segments: readonly FactTranscriptSegment[],
  segmentIds: readonly string[]
): boolean {
  if (!quoteText) return false
  const byId = new Map(segments.map((s) => [s.id, s.text]))
  for (const id of segmentIds) {
    const text = byId.get(id)
    if (text != null && text.includes(quoteText)) return true
  }
  return false
}
