import type { LyricTrackingDocument } from '../../../../src/shared/lyricTracking/types'
import { createLexicalEvidenceMatcher } from '../../../../src/shared/lyricTracking/evidence/lexicalEvidenceMatcher'
import type { LyricEvidenceMatcher } from '../../../../src/shared/lyricTracking/evidence/types'
import {
  createAdaptiveLyricTracker,
  type AdaptiveLyricTracker
} from '../../../../src/shared/lyricTracking/tracker/adaptiveLyricTracker'
import type { LyricTrackerPolicy } from '../../../../src/shared/lyricTracking/tracker/policy'
import type { LyricTrackerMode } from '../../../../src/shared/lyricTracking/tracker/types'
import type {
  LyricFollowingState,
  LyricFollowingTracker,
  ReplayOperatorEvent,
  ReplayTranscriptEvent,
  TrackerResetReceipt,
  TrackerPrediction
} from './types'

export interface AdaptiveTrackerAdapterOptions {
  matcher?: LyricEvidenceMatcher
  tracker?: AdaptiveLyricTracker
  policy?: Partial<LyricTrackerPolicy>
}

/**
 * Bridge AdaptiveLyricTracker → LyricFollowingTracker for VRS-164 harness.
 */
export class AdaptiveLyricTrackerAdapter implements LyricFollowingTracker {
  private readonly matcher: LyricEvidenceMatcher
  private readonly tracker: AdaptiveLyricTracker
  private document: LyricTrackingDocument | null = null

  constructor(options?: AdaptiveTrackerAdapterOptions) {
    this.matcher = options?.matcher ?? createLexicalEvidenceMatcher()
    this.tracker = options?.tracker ?? createAdaptiveLyricTracker(options?.policy)
  }

  reset(document: LyricTrackingDocument): TrackerResetReceipt {
    this.document = document
    this.tracker.bindDocument(document)
    this.matcher.invalidateCache()
    const result = this.tracker.apply({
      type: 'reset',
      tMs: 0,
      sourceRevision: document.sourceRevision
    })
    const accepted =
      result.snapshot.tMs === 0 &&
      result.snapshot.sourceRevision === document.sourceRevision &&
      result.snapshot.transitionReason !== 'ignored_out_of_order'
    return {
      accepted,
      tMs: 0,
      sourceRevision: document.sourceRevision,
      reason: result.snapshot.transitionReason ?? undefined
    }
  }

  ingestOperator(event: ReplayOperatorEvent): TrackerPrediction | null {
    if (!this.document) return null

    if (event.type === 'manual_jump' || event.type === 'anchor') {
      const result = this.tracker.apply({
        type: 'manual_anchor',
        tMs: event.tMs,
        lineId: event.lineId,
        slideId: event.slideId,
        occurrenceId: event.occurrenceId
      })
      return this.toPrediction(result.snapshot)
    }
    if (event.type === 'silence_start') {
      const result = this.tracker.apply({ type: 'silence_start', tMs: event.tMs })
      return this.toPrediction(result.snapshot)
    }
    if (event.type === 'silence_end') {
      const result = this.tracker.apply({ type: 'silence_end', tMs: event.tMs })
      return this.toPrediction(result.snapshot)
    }
    return null
  }

  ingestTranscript(event: ReplayTranscriptEvent): TrackerPrediction {
    if (!this.document) {
      return {
        tMs: event.tMs,
        state: 'UNCERTAIN',
        occurrenceId: null,
        slideId: null,
        lineId: null,
        confidence: 0,
        processingLatencyMs: null
      }
    }

    const committed = event.snapshot.retrieval.committedText
    const provisional = event.snapshot.display.provisionalTail
    const snapshot = this.tracker.getSnapshot()
    const anchorLineId = snapshot.lineId ?? snapshot.lastConfidentAnchor?.lineId

    let evidence = this.matcher.match(
      {
        committedText: committed,
        provisionalTail: provisional,
        tMs: event.tMs
      },
      this.document,
      {
        mode: 'local',
        anchorLineId: anchorLineId ?? undefined,
        neighbourhoodRadius: 8,
        maxCandidates: 32
      }
    )

    const top = evidence[0]
    if (
      !top ||
      top.contentScore < 0.25 ||
      snapshot.mode === 'REACQUIRING' ||
      snapshot.mode === 'IDLE' ||
      snapshot.mode === 'UNCERTAIN'
    ) {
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
    const result = this.tracker.apply({
      type: 'evidence',
      tMs: event.tMs,
      evidence
    })

    return this.toPrediction(result.snapshot)
  }

  private toPrediction(
    snapshot: ReturnType<AdaptiveLyricTracker['getSnapshot']>,
    processingLatencyMs: number | null = null
  ): TrackerPrediction {
    return {
      tMs: snapshot.tMs,
      state: mapMode(snapshot.mode),
      occurrenceId: snapshot.occurrenceId,
      slideId: snapshot.slideId,
      lineId: snapshot.lineId,
      confidence: snapshot.confidence,
      processingLatencyMs
    }
  }
}

function mapMode(mode: LyricTrackerMode): LyricFollowingState {
  if (mode === 'IDLE') return 'UNCERTAIN'
  return mode
}

export function createAdaptiveLyricTrackerAdapter(
  options?: AdaptiveTrackerAdapterOptions
): LyricFollowingTracker {
  return new AdaptiveLyricTrackerAdapter(options)
}
