import { tokenizeWords } from './normalizeEnglish'

function wordsEqual(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * Merge consecutive sliding-window decode strings using suffix/prefix word overlap.
 * Produces a cumulative utterance estimate suitable for LocalAgreement-2.
 */
export function mergeSlidingWindowText(previousText: string, latestText: string): string {
  const previousWords = tokenizeWords(previousText.trim())
  const latestWords = tokenizeWords(latestText.trim())
  if (previousWords.length === 0) return latestWords.join(' ')
  if (latestWords.length === 0) return previousWords.join(' ')

  let bestOverlap = 0
  const maxOverlap = Math.min(previousWords.length, latestWords.length)
  for (let overlap = 1; overlap <= maxOverlap; overlap += 1) {
    let matches = true
    for (let index = 0; index < overlap; index += 1) {
      if (
        !wordsEqual(previousWords[previousWords.length - overlap + index]!, latestWords[index]!)
      ) {
        matches = false
        break
      }
    }
    if (matches) bestOverlap = overlap
  }

  if (bestOverlap === 0) {
    return latestText.trim()
  }
  return [...previousWords, ...latestWords.slice(bestOverlap)].join(' ')
}

export class SlidingWindowHypothesisNormalizer {
  private utteranceEstimate = ''
  private lastWindowStartMs: number | null = null

  reset(): void {
    this.utteranceEstimate = ''
    this.lastWindowStartMs = null
  }

  normalize(text: string, windowStartMs?: number): string {
    const trimmed = text.trim()
    if (!trimmed) return this.utteranceEstimate

    if (
      this.utteranceEstimate &&
      windowStartMs != null &&
      this.lastWindowStartMs != null &&
      windowStartMs > this.lastWindowStartMs
    ) {
      this.utteranceEstimate = mergeSlidingWindowText(this.utteranceEstimate, trimmed)
    } else if (!this.utteranceEstimate) {
      this.utteranceEstimate = trimmed
    } else {
      this.utteranceEstimate = mergeSlidingWindowText(this.utteranceEstimate, trimmed)
    }

    if (windowStartMs != null) {
      this.lastWindowStartMs = windowStartMs
    }
    return this.utteranceEstimate
  }
}
