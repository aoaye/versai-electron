import type { LyricTrackingDocument } from '../types'
import { buildOrderedLyricPositions } from '../orderedLines'
import type { LyricCandidateScope } from './types'
import { DEFAULT_EVIDENCE_MATCHER_CONFIG } from './types'

export interface CandidateLineRef {
  lineId: string
  occurrenceId: string
  slideId: string
  definitionId: string
  orderedIndex: number
}

/**
 * Resolve bounded candidate line refs for local / global / explicit scope.
 */
export function resolveCandidateLines(
  document: LyricTrackingDocument,
  scope: LyricCandidateScope
): CandidateLineRef[] {
  const ordered = buildOrderedLyricPositions(document)
  const maxCandidates = scope.maxCandidates ?? DEFAULT_EVIDENCE_MATCHER_CONFIG.defaultMaxCandidates

  const toRef = (index: number): CandidateLineRef | null => {
    const pos = ordered[index]
    if (!pos) return null
    const line = document.linesById[pos.lineId]
    if (!line) return null
    return {
      lineId: pos.lineId,
      occurrenceId: pos.occurrenceId,
      slideId: pos.slideId,
      definitionId: line.definitionId,
      orderedIndex: index
    }
  }

  if (scope.mode === 'explicit') {
    const ids = scope.lineIds ?? []
    const refs: CandidateLineRef[] = []
    for (const lineId of ids) {
      const index = ordered.findIndex((p) => p.lineId === lineId)
      const ref = toRef(index)
      if (ref) refs.push(ref)
      if (refs.length >= maxCandidates) break
    }
    return refs
  }

  if (scope.mode === 'global') {
    const refs: CandidateLineRef[] = []
    for (let i = 0; i < ordered.length && refs.length < maxCandidates; i += 1) {
      const ref = toRef(i)
      if (ref) refs.push(ref)
    }
    return refs
  }

  // local
  const radius =
    scope.neighbourhoodRadius ?? DEFAULT_EVIDENCE_MATCHER_CONFIG.defaultNeighbourhoodRadius
  let center = 0
  if (scope.anchorLineId) {
    const found = ordered.findIndex((p) => p.lineId === scope.anchorLineId)
    if (found >= 0) center = found
  }

  const start = Math.max(0, center - radius)
  const end = Math.min(ordered.length - 1, center + radius)
  const refs: CandidateLineRef[] = []
  for (let i = start; i <= end && refs.length < maxCandidates; i += 1) {
    const ref = toRef(i)
    if (ref) refs.push(ref)
  }
  return refs
}
