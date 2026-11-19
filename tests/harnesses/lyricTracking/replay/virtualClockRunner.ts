import { buildLyricsSlidesAndTracking } from '../../../../src/shared/lyricTracking/buildLyricTrackingDocument'
import type { LyricTrackingDocument } from '../../../../src/shared/lyricTracking/types'
import type {
  LyricFollowingFixtureCase,
  LyricFollowingTracker,
  ReplayOperatorEvent,
  ReplayTranscriptEvent,
  TrackerResetReceipt,
  TrackerPrediction
} from './types'

export interface ReplayTimelineEvent {
  tMs: number
  kind: 'transcript' | 'operator'
  order: number
  transcript?: ReplayTranscriptEvent
  operator?: ReplayOperatorEvent
}

export interface ReplayRunResult {
  caseId: string
  document: LyricTrackingDocument
  resetReceipt: TrackerResetReceipt
  predictions: TrackerPrediction[]
}

function buildTimeline(fixtureCase: LyricFollowingFixtureCase): ReplayTimelineEvent[] {
  const events: ReplayTimelineEvent[] = [
    ...fixtureCase.transcriptEvents.map((transcript, order) => ({
      tMs: transcript.tMs,
      kind: 'transcript' as const,
      order,
      transcript
    })),
    ...(fixtureCase.operatorEvents ?? []).map((operator, order) => ({
      tMs: operator.tMs,
      kind: 'operator' as const,
      order,
      operator
    }))
  ]

  events.sort((a, b) => {
    if (a.tMs !== b.tMs) return a.tMs - b.tMs
    if (a.kind === b.kind) return a.order - b.order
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
  idPrefix = 'replay',
  processingLatencyMode: 'runtime' | 'disabled' = 'runtime'
): ReplayRunResult {
  const { document } = buildLyricsSlidesAndTracking({
    lyrics: fixtureCase.song.lyrics,
    idPrefix,
    songId: fixtureCase.song.id,
    songUpdatedAt: fixtureCase.song.updatedAt
  })

  const resetReceipt = tracker.reset(document)
  if (
    !resetReceipt.accepted ||
    resetReceipt.tMs !== 0 ||
    resetReceipt.sourceRevision !== document.sourceRevision
  ) {
    throw new Error(
      `${fixtureCase.id}: tracker rejected clean reset for ${document.sourceRevision} (${resetReceipt.reason ?? 'no reason'})`
    )
  }

  const predictions: TrackerPrediction[] = []
  for (const event of buildTimeline(fixtureCase)) {
    if (event.kind === 'operator' && event.operator) {
      const prediction = tracker.ingestOperator(event.operator)
      if (prediction) predictions.push(prediction)
      continue
    }
    if (event.kind === 'transcript' && event.transcript) {
      const startedAt = performance.now()
      const prediction = tracker.ingestTranscript(event.transcript)
      const processingLatencyMs =
        processingLatencyMode === 'runtime' ? performance.now() - startedAt : null
      predictions.push({ ...prediction, processingLatencyMs })
    }
  }

  return { caseId: fixtureCase.id, document, resetReceipt, predictions }
}
