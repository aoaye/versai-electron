import type {
  OperatorPhaseAnchor,
  ReplayPlanSnapshot,
  ReplayServiceEvent,
  ReplayTranscriptSegment,
  ServiceUnderstandingFixtureCase,
  ServiceUnderstandingPrediction,
  ServiceUnderstandingRecognizer,
  RecognizerResetReceipt
} from './types'

export type ReplayTimelineKind = 'operator' | 'plan' | 'factual' | 'transcript' | 'correction'

const KIND_PRIORITY: Record<ReplayTimelineKind, number> = {
  operator: 0,
  plan: 1,
  factual: 2,
  transcript: 3,
  correction: 4
}

export interface ReplayTimelineEvent {
  serviceUs: number
  kind: ReplayTimelineKind
  order: number
  operator?: OperatorPhaseAnchor
  plan?: ReplayPlanSnapshot
  factual?: ReplayServiceEvent
  transcript?: ReplayTranscriptSegment
  correction?: ReplayTranscriptSegment
}

export interface ReplayRunResult {
  caseId: string
  resetReceipt: RecognizerResetReceipt
  predictions: ServiceUnderstandingPrediction[]
  timeline: ReplayTimelineEvent[]
}

/**
 * Deterministic merge by serviceUs.
 * Tie-break: operator → plan → factual event → transcript → correction.
 * Within the same kind, original array order is retained.
 */
export function buildTimeline(fixtureCase: ServiceUnderstandingFixtureCase): ReplayTimelineEvent[] {
  const events: ReplayTimelineEvent[] = [
    ...(fixtureCase.operatorPhaseAnchors ?? []).map((operator, order) => ({
      serviceUs: operator.serviceUs,
      kind: 'operator' as const,
      order,
      operator
    })),
    ...(fixtureCase.planSnapshot
      ? [
          {
            serviceUs: 0,
            kind: 'plan' as const,
            order: 0,
            plan: fixtureCase.planSnapshot
          }
        ]
      : []),
    ...fixtureCase.factualEvents.map((factual, order) => ({
      serviceUs: factual.serviceUs,
      kind: 'factual' as const,
      order,
      factual
    })),
    ...fixtureCase.transcriptSegments.map((transcript, order) => ({
      serviceUs: transcript.startServiceUs,
      kind: 'transcript' as const,
      order,
      transcript
    })),
    ...(fixtureCase.corrections ?? []).map((correction, order) => ({
      serviceUs: correction.startServiceUs,
      kind: 'correction' as const,
      order,
      correction
    }))
  ]

  events.sort((a, b) => {
    if (a.serviceUs !== b.serviceUs) return a.serviceUs - b.serviceUs
    const priority = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind]
    if (priority !== 0) return priority
    return a.order - b.order
  })

  return events
}

/**
 * Deterministic virtual-clock replay — no wall-clock sleeps.
 */
export function replayFixtureCase(
  fixtureCase: ServiceUnderstandingFixtureCase,
  recognizer: ServiceUnderstandingRecognizer,
  processingLatencyMode: 'runtime' | 'disabled' = 'disabled'
): ReplayRunResult {
  const planSnapshot = fixtureCase.planSnapshot ?? null
  const resetReceipt = recognizer.reset({
    caseId: fixtureCase.id,
    planSnapshot,
    analysisConfigVersion: 'service-understanding-replay-v1'
  })
  if (
    !resetReceipt.accepted ||
    resetReceipt.serviceUs !== 0 ||
    resetReceipt.caseId !== fixtureCase.id
  ) {
    throw new Error(
      `${fixtureCase.id}: recognizer rejected clean reset (${resetReceipt.reason ?? 'no reason'})`
    )
  }

  const timeline = buildTimeline(fixtureCase)
  const predictions: ServiceUnderstandingPrediction[] = []

  for (const event of timeline) {
    const startedAt = processingLatencyMode === 'runtime' ? performance.now() : null
    let emitted: ServiceUnderstandingPrediction[] = []

    if (event.kind === 'operator' && event.operator) {
      emitted = recognizer.ingestOperatorAnchor(event.operator)
    } else if (event.kind === 'plan' && event.plan) {
      emitted = recognizer.ingestPlanCue(event.plan, event.serviceUs)
    } else if (event.kind === 'factual' && event.factual) {
      emitted = recognizer.ingestFactualEvent(event.factual)
    } else if (event.kind === 'transcript' && event.transcript) {
      emitted = recognizer.ingestTranscriptSegment(event.transcript)
    } else if (event.kind === 'correction' && event.correction) {
      emitted = recognizer.ingestCorrection(event.correction)
    }

    const processingLatencyMs = startedAt === null ? null : performance.now() - startedAt

    for (const prediction of emitted) {
      predictions.push({
        ...prediction,
        processingLatencyMs: processingLatencyMode === 'runtime' ? processingLatencyMs : null
      })
    }
  }

  return {
    caseId: fixtureCase.id,
    resetReceipt,
    predictions,
    timeline
  }
}
