import type {
  ProductionEventDefinition,
  ProductionFeedbackValue,
  ProductionQueryDefinition,
  ProductionStateSnapshot
} from './types'

/**
 * Derive feedback values from authoritative application state.
 * Feedback must never enqueue commands — this function is pure and side-effect free.
 */
export function deriveProductionFeedback(
  events: readonly ProductionEventDefinition[],
  snapshot: ProductionStateSnapshot,
  correlationHint: string | null = null
): ProductionFeedbackValue[] {
  const byId = new Map(events.map((event) => [event.id, event]))
  const values: ProductionFeedbackValue[] = []

  const push = (eventId: string, value: string | number | boolean | null): void => {
    const def = byId.get(eventId)
    if (!def || def.derivedFromState !== true) return
    values.push({
      eventId,
      value,
      stateAtMs: snapshot.atMs,
      correlationHint
    })
  }

  push('feedback.output_mode', snapshot.outputMode)
  push('feedback.live_item_id', snapshot.liveItemId)
  push('feedback.live_slide_id', snapshot.liveSlideId)
  push('feedback.preview_item_id', snapshot.previewItemId)
  push('feedback.automation_available', snapshot.automationAvailable)
  push('feedback.service_time_us', snapshot.serviceTimeUs == null ? null : snapshot.serviceTimeUs)
  push('feedback.lighting_armed', snapshot.lightingArmed)
  push('feedback.lighting_phase', snapshot.lightingPhase)
  push('feedback.lighting_last_error', snapshot.lightingLastError)
  push('feedback.cue_armed', snapshot.cueArmed)
  push('feedback.cue_phase', snapshot.cuePhase)
  push('feedback.cue_last_error', snapshot.cueLastError)

  return values
}

/**
 * Reject feedback that is not derived from a known derivedFromState event.
 * Used by transports before applying outbound feedback (never to enqueue commands).
 */
export function assertFeedbackDerivedFromState(
  events: readonly ProductionEventDefinition[],
  feedback: readonly ProductionFeedbackValue[]
): { ok: true } | { ok: false; code: string; message: string } {
  const byId = new Map(events.map((event) => [event.id, event]))
  for (const value of feedback) {
    const def = byId.get(value.eventId)
    if (!def) {
      return {
        ok: false,
        code: 'feedback_unknown_event',
        message: `Unknown feedback event ${value.eventId}`
      }
    }
    if (def.derivedFromState !== true) {
      return {
        ok: false,
        code: 'feedback_not_derived',
        message: `Feedback event ${value.eventId} is not derivedFromState`
      }
    }
  }
  return { ok: true }
}

export function queryFeedbackIds(
  queries: readonly ProductionQueryDefinition[],
  queryId: string
): readonly string[] {
  return queries.find((query) => query.id === queryId)?.feedbackIds ?? []
}
