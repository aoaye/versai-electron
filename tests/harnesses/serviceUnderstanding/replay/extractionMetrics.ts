import type {
  ExtractionMetricValues,
  GroundTruthFactEvidence,
  PredictedFactEvidence,
  ReplayTranscriptSegment,
  ServiceUnderstandingPrediction
} from './types'

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

function segmentOverlapsWindow(
  segment: ReplayTranscriptSegment,
  startServiceUs: number,
  endServiceUs: number | null | undefined
): boolean {
  const windowEnd = endServiceUs == null ? Number.POSITIVE_INFINITY : endServiceUs
  const segmentEnd = segment.endServiceUs == null ? segment.startServiceUs : segment.endServiceUs
  // Half-open overlap on [start, end); open-ended segments touch at start.
  return segment.startServiceUs < windowEnd && segmentEnd >= startServiceUs
}

/**
 * Heuristic predicted evidence for a fact window: all transcript (tip) segment IDs
 * that overlap the fact's service-time window.
 */
export function heuristicPredictedEvidenceIds(
  fact: GroundTruthFactEvidence,
  segments: ReplayTranscriptSegment[]
): string[] {
  return segments
    .filter((segment) => segmentOverlapsWindow(segment, fact.startServiceUs, fact.endServiceUs))
    .map((segment) => segment.id)
}

function collectPredictedFacts(
  predictions: ServiceUnderstandingPrediction[]
): PredictedFactEvidence[] {
  const byId = new Map<string, PredictedFactEvidence>()
  for (const prediction of predictions) {
    for (const fact of prediction.predictedFacts ?? []) {
      byId.set(fact.id, fact)
    }
  }
  return [...byId.values()]
}

/**
 * Extraction precision/recall over facts.
 * When recognizer predictions omit predictedFacts, uses stream-overlap heuristic:
 * predicted evidence = transcript segment IDs overlapping each fact window.
 * Null when groundTruthFacts is empty/absent.
 */
export function scoreExtractionCase(
  groundTruthFacts: GroundTruthFactEvidence[] | undefined,
  transcriptSegments: ReplayTranscriptSegment[],
  corrections: ReplayTranscriptSegment[] | undefined,
  predictions: ServiceUnderstandingPrediction[] = []
): ExtractionMetricValues {
  const facts = groundTruthFacts ?? []
  if (facts.length === 0) {
    return { precision: null, recall: null }
  }

  const streamSegments = [...transcriptSegments, ...(corrections ?? [])]
  const predictedFacts = collectPredictedFacts(predictions)
  const predictedById = new Map(predictedFacts.map((fact) => [fact.id, fact]))

  let tp = 0
  let fp = 0
  let fn = 0

  for (const fact of facts) {
    const truth = new Set(fact.evidenceSegmentIds)
    const predictedIds =
      predictedById.get(fact.id)?.evidenceSegmentIds ??
      heuristicPredictedEvidenceIds(fact, streamSegments)
    const predicted = new Set(predictedIds)

    for (const id of predicted) {
      if (truth.has(id)) tp += 1
      else fp += 1
    }
    for (const id of truth) {
      if (!predicted.has(id)) fn += 1
    }
  }

  return {
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn)
  }
}

export function aggregateExtractionMetrics(
  values: ExtractionMetricValues[]
): ExtractionMetricValues {
  const precisionSamples = values
    .map((value) => value.precision)
    .filter((value): value is number => value !== null)
  const recallSamples = values
    .map((value) => value.recall)
    .filter((value): value is number => value !== null)
  return {
    precision:
      precisionSamples.length === 0
        ? null
        : precisionSamples.reduce((sum, value) => sum + value, 0) / precisionSamples.length,
    recall:
      recallSamples.length === 0
        ? null
        : recallSamples.reduce((sum, value) => sum + value, 0) / recallSamples.length
  }
}
