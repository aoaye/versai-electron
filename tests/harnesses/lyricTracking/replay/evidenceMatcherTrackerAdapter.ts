import type { LyricTrackingDocument } from '../../../../src/shared/lyricTracking/types'
import {
  createLexicalEvidenceMatcher,
  type LexicalEvidenceMatcherOptions
} from '../../../../src/shared/lyricTracking/evidence/lexicalEvidenceMatcher'
import type { LyricEvidenceMatcher } from '../../../../src/shared/lyricTracking/evidence/types'
import { buildOrderedLyricPositions, type OrderedLyricPosition } from './orderedLines'
import type {
  LyricFollowingState,
  LyricFollowingTracker,
  ReplayOperatorEvent,
  ReplayTranscriptEvent,
  TrackerResetReceipt,
  TrackerPrediction
} from './types'

export interface EvidenceMatcherTrackerOptions {
  matcher?: LyricEvidenceMatcher
  matcherOptions?: LexicalEvidenceMatcherOptions
  /** Minimum contentScore to emit TRACKING. */
  minContentScore?: number
  /** Prefer global search when score falls below this. */
  reacquireBelow?: number
}

/**
 * Thin adapter: LyricEvidenceMatcher → LyricFollowingTracker for VRS-164 harness.
 * Occurrence choice remains provisional (VRS-166); equal content scores leave first-ranked line.
 */
export class EvidenceMatcherTrackerAdapter implements LyricFollowingTracker {
  private readonly matcher: LyricEvidenceMatcher
  private readonly minContentScore: number
  private readonly reacquireBelow: number
  private document: LyricTrackingDocument | null = null
  private positions: OrderedLyricPosition[] = []
  private currentLineIndex = 0
  private inSilence = false

  constructor(options?: EvidenceMatcherTrackerOptions) {
    this.matcher = options?.matcher ?? createLexicalEvidenceMatcher(options?.matcherOptions)
    this.minContentScore = options?.minContentScore ?? 0.35
    this.reacquireBelow = options?.reacquireBelow ?? 0.25
  }

  reset(document: LyricTrackingDocument): TrackerResetReceipt {
    this.document = document
    this.positions = buildOrderedLyricPositions(document)
    this.currentLineIndex = 0
    this.inSilence = false
    this.matcher.invalidateCache()
    return { accepted: true, tMs: 0, sourceRevision: document.sourceRevision }
  }

  ingestOperator(event: ReplayOperatorEvent): TrackerPrediction | null {
    if (event.type === 'manual_jump' || event.type === 'anchor') {
      const targetIndex = this.resolveJumpTarget(event)
      if (targetIndex !== null) {
        this.currentLineIndex = targetIndex
        return this.prediction(event.tMs, 'TRACKING', null, 0.8)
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
    if (!this.document || this.positions.length === 0) {
      return this.prediction(event.tMs, 'UNCERTAIN', null, 0)
    }

    const committed = event.snapshot.retrieval.committedText
    const provisional = event.snapshot.display.provisionalTail
    if (!committed.trim() && !provisional.trim()) {
      return this.prediction(event.tMs, this.inSilence ? 'INSTRUMENTAL' : 'UNCERTAIN', null, 0.1)
    }

    const anchor = this.positions[this.currentLineIndex]
    const local = this.matcher.match(
      {
        committedText: committed,
        provisionalTail: provisional,
        tMs: event.tMs
      },
      this.document,
      {
        mode: 'local',
        anchorLineId: anchor?.lineId,
        neighbourhoodRadius: 8,
        maxCandidates: 32
      }
    )

    let evidence = local
    const bestLocal = local[0]
    if (!bestLocal || bestLocal.contentScore < this.reacquireBelow) {
      evidence = this.matcher.match(
        {
          committedText: committed,
          provisionalTail: provisional,
          tMs: event.tMs
        },
        this.document,
        { mode: 'global', maxCandidates: 64 }
      )
    }

    const top = evidence[0]
    const latency = null

    if (!top || top.contentScore < this.minContentScore) {
      if (!top || top.contentScore === 0) {
        return this.prediction(event.tMs, 'UNCERTAIN', latency, 0.1)
      }
      return this.prediction(event.tMs, 'AD_LIB', latency, 0.15)
    }

    const nextIndex = this.positions.findIndex((p) => p.lineId === top.lineId)
    if (nextIndex >= 0) this.currentLineIndex = nextIndex
    this.inSilence = false

    return {
      tMs: event.tMs,
      state: 'TRACKING' as LyricFollowingState,
      occurrenceId: top.occurrenceId,
      slideId: top.slideId,
      lineId: top.lineId,
      confidence: Math.min(1, top.contentScore),
      processingLatencyMs: latency
    }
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
}

export function createEvidenceMatcherTracker(
  options?: EvidenceMatcherTrackerOptions
): LyricFollowingTracker {
  return new EvidenceMatcherTrackerAdapter(options)
}
