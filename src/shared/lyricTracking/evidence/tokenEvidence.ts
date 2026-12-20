import { levenshteinDistance } from '../../textDistance'
import type { MatchedTokenSpan } from './types'

export interface OrderedTokenEvidence {
  score: number
  matchedSpans: MatchedTokenSpan[]
  missingLineTokens: string[]
}

/**
 * Ordered token overlap: rewards preserving relative order of shared tokens.
 * Score in [0, 1].
 */
export function scoreOrderedTokenOverlap(
  transcriptTokens: string[],
  lineTokens: string[]
): OrderedTokenEvidence {
  if (transcriptTokens.length === 0 || lineTokens.length === 0) {
    return {
      score: 0,
      matchedSpans: [],
      missingLineTokens: [...lineTokens]
    }
  }

  const matchedSpans: MatchedTokenSpan[] = []
  const matchedLine = new Set<number>()
  let tCursor = 0

  for (let li = 0; li < lineTokens.length; li += 1) {
    const token = lineTokens[li]!
    for (let ti = tCursor; ti < transcriptTokens.length; ti += 1) {
      if (transcriptTokens[ti] === token) {
        matchedSpans.push({
          transcriptTokenIndex: ti,
          lineTokenIndex: li,
          token
        })
        matchedLine.add(li)
        tCursor = ti + 1
        break
      }
    }
  }

  const missingLineTokens = lineTokens.filter((_, i) => !matchedLine.has(i))
  const coverage = matchedSpans.length / lineTokens.length
  const orderPenalty =
    matchedSpans.length <= 1
      ? 1
      : matchedSpans.every(
            (span, i) =>
              i === 0 || span.transcriptTokenIndex > matchedSpans[i - 1]!.transcriptTokenIndex
          )
        ? 1
        : 0.75

  return {
    score: Math.min(1, coverage * orderPenalty),
    matchedSpans,
    missingLineTokens
  }
}

/**
 * Bounded normalized Levenshtein similarity over short strings. Score in [0, 1].
 */
export function scoreEditSimilarity(a: string, b: string): number {
  if (!a && !b) return 1
  if (!a || !b) return 0
  if (a === b) return 1

  const maxLen = Math.max(a.length, b.length)
  if (maxLen === 0) return 1

  // Cap expensive DP for long windows
  const aTrim = a.length > 96 ? a.slice(-96) : a
  const bTrim = b.length > 96 ? b.slice(0, 96) : b
  const dist = levenshteinDistance(aTrim, bTrim)
  return Math.max(0, 1 - dist / Math.max(aTrim.length, bTrim.length))
}
