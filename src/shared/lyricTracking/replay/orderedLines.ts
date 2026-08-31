import type { LyricTrackingDocument } from '../types'

export interface OrderedLyricPosition {
  lineIndex: number
  lineId: string
  occurrenceId: string
  slideId: string
  matchingText: string
  displayText: string
}

/**
 * Flatten a tracking document into presentation order for sequential matching.
 */
export function buildOrderedLyricPositions(
  document: LyricTrackingDocument
): OrderedLyricPosition[] {
  const positions: OrderedLyricPosition[] = []
  let lineIndex = 0

  for (const slide of document.slides) {
    for (const lineId of slide.lineIds) {
      const line = document.linesById[lineId]
      if (!line) continue
      positions.push({
        lineIndex,
        lineId,
        occurrenceId: slide.occurrenceId,
        slideId: slide.slideId,
        matchingText: line.matchingText,
        displayText: line.displayText
      })
      lineIndex += 1
    }
  }

  return positions
}
