import { mergeFactPolicy, type FactExtractionPolicy } from './policy'
import { FACTS_CONFIG_VERSION, type FactOccurrence, type FactTranscriptSegment } from './types'

const ACTION_PATTERNS: Array<{ re: RegExp; kind: 'ACTION_ITEM' | 'DECISION'; label: string }> = [
  { re: /\baction\s+item\b[:\s]+(.{8,200})/gi, kind: 'ACTION_ITEM', label: 'action item' },
  { re: /\bwe\s+will\b(.{8,200}?)(?:[.!?]|$)/gi, kind: 'ACTION_ITEM', label: 'we will' },
  { re: /\blet'?s\b(.{8,200}?)(?:[.!?]|$)/gi, kind: 'ACTION_ITEM', label: "let's" },
  { re: /\bwe\s+decided\b(.{8,200}?)(?:[.!?]|$)/gi, kind: 'DECISION', label: 'we decided' },
  {
    re: /\bthe\s+decision\s+is\b(.{8,200}?)(?:[.!?]|$)/gi,
    kind: 'DECISION',
    label: 'the decision is'
  },
  {
    re: /\bwe\s+have\s+decided\b(.{8,200}?)(?:[.!?]|$)/gi,
    kind: 'DECISION',
    label: 'we have decided'
  }
]

/**
 * Deterministic keyword heuristics for explicit decisions / action items.
 * Always PROPOSED — never creates external tasks or messages.
 * Requires an explicit confirmation cue phrase; bare imperatives are ignored.
 */
export function extractDecisionsAndActions(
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

    for (const pattern of ACTION_PATTERNS) {
      pattern.re.lastIndex = 0
      let match: RegExpExecArray | null
      while ((match = pattern.re.exec(text)) !== null) {
        const full = match[0]
        const charStart = match.index
        const charEnd = charStart + full.length
        const snippet = full.trim()
        if (snippet.length < 12) continue

        const dedupeKey = `${pattern.kind}:${segment.id}:${charStart}`
        if (seen.has(dedupeKey)) continue
        seen.add(dedupeKey)

        seq += 1
        out.push({
          id: `${pattern.kind.toLowerCase()}-${seq}-${segment.id}-${charStart}`,
          sequence: seq,
          kind: pattern.kind,
          status: 'PROPOSED',
          source: 'INTERPRETED',
          startServiceUs: startUs,
          endServiceUs: endUs,
          confidence: policy.decisionActionConfidence,
          payload: {
            label: snippet.length > 120 ? `${snippet.slice(0, 117)}...` : snippet,
            resourceId: null,
            canonicalIds: [],
            quoteText: null,
            notes: `cue:${pattern.label}`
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
