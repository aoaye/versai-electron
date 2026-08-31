import { buildLyricsSlidesAndTracking } from '../buildLyricTrackingDocument'
import type { LyricTrackingDocument } from '../types'
import type {
  LyricFollowingFixtureCase,
  LyricFollowingTracker,
  ReplayOperatorEvent,
  ReplayTranscriptEvent,
  TrackerPrediction
} from './types'

export interface ReplayTimelineEvent {
  tMs: number
  kind: 'transcript' | 'operator'
  transcript?: ReplayTranscriptEvent
  operator?: ReplayOperatorEvent
}

export interface ReplayRunResult {
  caseId: string
  document: LyricTrackingDocument
  predictions: TrackerPrediction[]
}

function buildTimeline(fixtureCase: LyricFollowingFixtureCase): ReplayTimelineEvent[] {
  const events: ReplayTimelineEvent[] = [
    ...fixtureCase.transcriptEvents.map((transcript) => ({
      tMs: transcript.tMs,
      kind: 'transcript' as const,
      transcript
    })),
    ...(fixtureCase.operatorEvents ?? []).map((operator) => ({
      tMs: operator.tMs,
      kind: 'operator' as const,
      operator
    }))
  ]

  events.sort((a, b) => {
    if (a.tMs !== b.tMs) return a.tMs - b.tMs
    if (a.kind === b.kind) return 0
    return a.kind === 'operator' ? -1 : 1
  })

  return events
}

/**
 * Deterministic virtual-clock replay — no wall-clock sleeps.
 */
export function replayFixtureCase(
  fixtureCase: LyricFollowingFixtureCase,
  tracker: LyricFollowingTracker,
  idPrefix = 'replay'
): ReplayRunResult {
  const { document } = buildLyricsSlidesAndTracking({
    lyrics: fixtureCase.song.lyrics,
    idPrefix,
    songId: fixtureCase.song.id,
    songUpdatedAt: fixtureCase.song.updatedAt
  })

  tracker.reset(document)

  const predictions: TrackerPrediction[] = []
  for (const event of buildTimeline(fixtureCase)) {
    if (event.kind === 'operator' && event.operator) {
      const prediction = tracker.ingestOperator(event.operator)
      if (prediction) predictions.push(prediction)
      continue
    }
    if (event.kind === 'transcript' && event.transcript) {
      predictions.push(tracker.ingestTranscript(event.transcript))
    }
  }

  return { caseId: fixtureCase.id, document, predictions }
}
