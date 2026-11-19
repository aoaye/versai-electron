import { normalizeLyricMatchingText } from '../../../../src/shared/lyricTracking/normalizeLyricLine'
import type { LyricTrackingDocument } from '../../../../src/shared/lyricTracking/types'
import { buildOrderedLyricPositions, type OrderedLyricPosition } from './orderedLines'
import type {
  LyricFollowingState,
  LyricFollowingTracker,
  ReplayOperatorEvent,
  ReplayTranscriptEvent,
  TrackerResetReceipt,
  TrackerPrediction
} from './types'

export interface LexicalBaselineOptions {
  /** Minimum normalized character overlap to accept a line match. */
  minMatchScore?: number
  /** How far forward to search from the current line. */
  forwardWindow?: number
}

function matchScore(committedNorm: string, line: OrderedLyricPosition): number {
  if (!line.matchingText) return 0
  if (committedNorm.includes(line.matchingText)) return line.matchingText.length
  const words = line.matchingText.split(/\s+/).filter(Boolean)
  if (words.length === 0) return 0
  let hits = 0
  for (const word of words) {
    if (committedNorm.includes(word)) hits += 1
  }
  return hits >= Math.ceil(words.length / 2) ? hits : 0
}

export class LexicalBaselineTracker implements LyricFollowingTracker {
  private positions: OrderedLyricPosition[] = []
  private currentLineIndex = 0
  private lastCommitted = ''
  private inSilence = false
  private readonly minMatchScore: number
  private readonly forwardWindow: number

  constructor(options?: LexicalBaselineOptions) {
    this.minMatchScore = options?.minMatchScore ?? 2
    this.forwardWindow = options?.forwardWindow ?? 6
  }

  reset(document: LyricTrackingDocument): TrackerResetReceipt {
    this.positions = buildOrderedLyricPositions(document)
    this.currentLineIndex = 0
    this.lastCommitted = ''
    this.inSilence = false
    return { accepted: true, tMs: 0, sourceRevision: document.sourceRevision }
  }

  ingestOperator(event: ReplayOperatorEvent): TrackerPrediction | null {
    if (event.type === 'manual_jump' || event.type === 'anchor') {
      const targetIndex = this.resolveJumpTarget(event)
      if (targetIndex !== null) {
        this.currentLineIndex = targetIndex
        return this.prediction(event.tMs, 'TRACKING', null)
      }
      return this.prediction(event.tMs, 'REACQUIRING', null, 0.2)
    }
    if (event.type === 'silence_start') {
      this.inSilence = true
      return this.prediction(event.tMs, 'INSTRUMENTAL', null, 0.9)
    }
    if (event.type === 'silence_end') {
      this.inSilence = false
      return this.prediction(event.tMs, 'REACQUIRING', null, 0.4)
    }
    return null
  }

  ingestTranscript(event: ReplayTranscriptEvent): TrackerPrediction {
    const committed = event.snapshot.retrieval.committedText
    const committedNorm = normalizeLyricMatchingText(committed)
    this.lastCommitted = committed

    if (!committedNorm.trim()) {
      return this.prediction(event.tMs, this.inSilence ? 'INSTRUMENTAL' : 'UNCERTAIN', null, 0.1)
    }

    if (this.positions.length === 0) {
      return this.prediction(event.tMs, 'UNCERTAIN', null, 0)
    }

    const best = this.findBestMatch(committedNorm)
    if (!best || best.score < this.minMatchScore) {
      if (!best || best.score === 0) {
        return this.prediction(event.tMs, 'UNCERTAIN', null, 0.1)
      }
      return this.prediction(event.tMs, 'AD_LIB', null, 0.15)
    }

    this.inSilence = false

    this.currentLineIndex = best.index
    return this.prediction(event.tMs, 'TRACKING', null, Math.min(1, best.score / 10))
  }

  private findBestMatch(committedNorm: string): { index: number; score: number } | null {
    let best: { index: number; score: number } | null = null
    const start = this.currentLineIndex
    const end = Math.min(this.positions.length - 1, start + this.forwardWindow)

    for (let i = start; i <= end; i += 1) {
      const score = matchScore(committedNorm, this.positions[i]!)
      if (!best || score > best.score) {
        best = { index: i, score }
      }
    }
    return best
  }

  private resolveJumpTarget(event: ReplayOperatorEvent): number | null {
    if (event.lineId) {
      const idx = this.positions.findIndex((p) => p.lineId === event.lineId)
      return idx >= 0 ? idx : null
    }
    if (event.slideId) {
      const idx = this.positions.findIndex((p) => p.slideId === event.slideId)
      return idx >= 0 ? idx : null
    }
    if (event.occurrenceId) {
      const idx = this.positions.findIndex((p) => p.occurrenceId === event.occurrenceId)
      return idx >= 0 ? idx : null
    }
    return null
  }

  private prediction(
    tMs: number,
    state: LyricFollowingState,
    processingLatencyMs: number | null,
    confidence = 0.7
  ): TrackerPrediction {
    const pos = this.positions[this.currentLineIndex]
    return {
      tMs,
      state,
      occurrenceId: state === 'TRACKING' ? (pos?.occurrenceId ?? null) : null,
      slideId: state === 'TRACKING' ? (pos?.slideId ?? null) : null,
      lineId: state === 'TRACKING' ? (pos?.lineId ?? null) : null,
      confidence,
      processingLatencyMs
    }
  }

  /** Exposed for tests — current committed text seen by the tracker. */
  getLastCommitted(): string {
    return this.lastCommitted
  }

  getCurrentLineIndex(): number {
    return this.currentLineIndex
  }
}

export function createLexicalBaselineTracker(
  options?: LexicalBaselineOptions
): LyricFollowingTracker {
  return new LexicalBaselineTracker(options)
}
