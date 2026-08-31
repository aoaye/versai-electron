import type { LyricMatchEvidence } from '../evidence/types'
import type { LyricTrackingDocument } from '../types'
import { buildOrderedLyricPositions } from '../orderedLines'
import type { LyricTrackerPolicy } from './policy'

export interface ScoredCandidate {
  evidence: LyricMatchEvidence
  priorAdjustedScore: number
  orderedIndex: number
}

/**
 * Apply forward / repeat / backward / anchor priors to ranked evidence.
 * Does not invent occurrence certainty — only re-ranks for the FSM.
 */
export function rankEvidenceWithPriors(
  evidence: LyricMatchEvidence[],
  document: LyricTrackingDocument,
  policy: LyricTrackerPolicy,
  context: {
    currentLineId: string | null
    currentOccurrenceId: string | null
    anchorLineId: string | null
    anchorActive: boolean
  }
): ScoredCandidate[] {
  const ordered = buildOrderedLyricPositions(document)
  const indexByLine = new Map(ordered.map((p) => [p.lineId, p.lineIndex]))
  const currentIndex =
    context.currentLineId !== null ? (indexByLine.get(context.currentLineId) ?? null) : null

  const currentOccurrence =
    context.currentOccurrenceId !== null
      ? document.occurrencesById[context.currentOccurrenceId]
      : undefined

  const scored: ScoredCandidate[] = evidence.map((item) => {
    let prior = 0
    const orderedIndex = indexByLine.get(item.lineId) ?? Number.MAX_SAFE_INTEGER

    if (currentIndex !== null && orderedIndex !== Number.MAX_SAFE_INTEGER) {
      const delta = orderedIndex - currentIndex
      if (delta >= 0 && delta <= 8) {
        prior += policy.forwardPrior * (1 - delta / 9)
      } else if (delta < 0 && Math.abs(delta) <= policy.maxBackwardSteps) {
        prior -= policy.forwardPrior * 0.5
      } else if (delta < -policy.maxBackwardSteps) {
        prior -= policy.forwardPrior
      }
    }

    if (currentOccurrence) {
      const candidateOcc = document.occurrencesById[item.occurrenceId]
      if (candidateOcc) {
        if (candidateOcc.parseIndex > currentOccurrence.parseIndex) {
          // Prefer later arrangement positions for identical repeated content.
          if (item.definitionId === candidateOcc.definitionId) {
            const earlierSameDef = evidence.some((other) => {
              if (other.definitionId !== item.definitionId) return false
              const otherOcc = document.occurrencesById[other.occurrenceId]
              return Boolean(
                otherOcc &&
                otherOcc.parseIndex > currentOccurrence.parseIndex &&
                otherOcc.parseIndex < candidateOcc.parseIndex
              )
            })
            if (!earlierSameDef) {
              prior += policy.repeatPrior
            }
          }
          prior += policy.forwardPrior * 0.25
        } else if (candidateOcc.parseIndex < currentOccurrence.parseIndex) {
          prior -= policy.repeatPrior * 0.5
        }
      }
    }

    if (context.anchorActive && context.anchorLineId && item.lineId === context.anchorLineId) {
      prior += policy.anchorIncumbencyBoost
    }

    return {
      evidence: item,
      priorAdjustedScore: Math.min(1, Math.max(0, item.contentScore + prior)),
      orderedIndex
    }
  })

  scored.sort((a, b) => {
    if (b.priorAdjustedScore !== a.priorAdjustedScore) {
      return b.priorAdjustedScore - a.priorAdjustedScore
    }
    if (a.orderedIndex !== b.orderedIndex) return a.orderedIndex - b.orderedIndex
    return a.evidence.lineId.localeCompare(b.evidence.lineId)
  })

  return scored.slice(0, policy.maxPendingCandidates)
}

export function predictNextOccurrences(
  document: LyricTrackingDocument,
  currentOccurrenceId: string | null,
  max: number
): { occurrenceId: string; score: number }[] {
  if (!currentOccurrenceId || max <= 0) return []
  const current = document.occurrencesById[currentOccurrenceId]
  if (!current) return []

  const predicted: { occurrenceId: string; score: number }[] = []
  let cursor = current.nextOccurrenceId
  let score = 0.9
  while (cursor && predicted.length < max) {
    predicted.push({ occurrenceId: cursor, score })
    const next = document.occurrencesById[cursor]
    cursor = next?.nextOccurrenceId
    score *= 0.85
  }
  return predicted
}
