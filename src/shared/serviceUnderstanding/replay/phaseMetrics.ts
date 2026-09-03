import { aggregateExtractionMetrics } from './extractionMetrics'
import { aggregateNoteEvidenceMetrics } from './noteEvidenceMetrics'
import { aggregateResourceMetrics, stubResourceMetrics } from './resourceMetrics'
import { aggregateTopicMetrics } from './topicMetrics'
import {
  NAMED_SERVICE_PHASES,
  SERVICE_UNDERSTANDING_METRICS_VERSION,
  SERVICE_UNDERSTANDING_SEMANTICS_ID,
  type GroundTruthPhaseInterval,
  type PhaseMetricValues,
  type PhaseMetricWeights,
  type ProcessingLatencyObservation,
  type ServicePhaseLabel,
  type ServiceUnderstandingAggregate,
  type ServiceUnderstandingCaseMetrics,
  type ServiceUnderstandingPrediction,
  type ServiceUnderstandingScenarioClass,
  type TopicMetricValues
} from './types'

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

function mean(total: number, count: number): number | null {
  return ratio(total, count)
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? null
}

function emptyPerPhase(): Record<string, number> {
  const result: Record<string, number> = {}
  for (const phase of NAMED_SERVICE_PHASES) result[phase] = 0
  return result
}

function emptyWeights(): PhaseMetricWeights {
  return {
    labelledDurationUs: 0,
    uncoveredDurationUs: 0,
    classifiedDurationUs: 0,
    correctDurationUs: 0,
    abstentionTpUs: 0,
    abstentionFpUs: 0,
    abstentionFnUs: 0,
    boundaryErrorTotalUs: 0,
    boundaryErrorCount: 0,
    predictionChangeCount: 0,
    dwellTotalUs: 0,
    dwellSegmentCount: 0,
    perPhaseTpUs: emptyPerPhase(),
    perPhaseFpUs: emptyPerPhase(),
    perPhaseFnUs: emptyPerPhase()
  }
}

export function stubTopicMetrics(): TopicMetricValues {
  return { boundaryF1: null, labelAccuracy: null }
}

export function stubExtractionMetrics(): ServiceUnderstandingCaseMetrics['extraction'] {
  return { precision: null, recall: null }
}

export function stubNoteEvidenceMetrics(): ServiceUnderstandingCaseMetrics['noteEvidence'] {
  return { citationCoverage: null, unsupportedClaimRate: null }
}

export { stubResourceMetrics }

export function processingLatencyObservation(
  samplesMs: number[],
  mode: ProcessingLatencyObservation['mode'] = 'disabled'
): ProcessingLatencyObservation {
  if (mode === 'disabled') {
    return {
      mode,
      nondeterministic: false,
      samplesMs: [],
      sampleCount: 0,
      totalMs: 0,
      meanMs: null,
      p50Ms: null,
      p95Ms: null
    }
  }
  const samples = [...samplesMs]
  const totalMs = samples.reduce((sum, latency) => sum + latency, 0)
  return {
    mode,
    nondeterministic: true,
    samplesMs: samples,
    sampleCount: samples.length,
    totalMs,
    meanMs: mean(totalMs, samples.length),
    p50Ms: percentile(samples, 0.5),
    p95Ms: percentile(samples, 0.95)
  }
}

export function derivePhaseMetricValues(weights: PhaseMetricWeights): PhaseMetricValues {
  let macroSum = 0
  let macroCount = 0
  let microTp = 0
  let microFp = 0
  let microFn = 0

  for (const phase of NAMED_SERVICE_PHASES) {
    const tp = weights.perPhaseTpUs[phase] ?? 0
    const fp = weights.perPhaseFpUs[phase] ?? 0
    const fn = weights.perPhaseFnUs[phase] ?? 0
    microTp += tp
    microFp += fp
    microFn += fn
    if (tp + fp + fn === 0) continue
    const precision = ratio(tp, tp + fp)
    const recall = ratio(tp, tp + fn)
    if (precision === null || recall === null || precision + recall === 0) continue
    macroSum += (2 * precision * recall) / (precision + recall)
    macroCount += 1
  }

  const microPrecision = ratio(microTp, microTp + microFp)
  const microRecall = ratio(microTp, microTp + microFn)
  const microF1 =
    microPrecision === null || microRecall === null || microPrecision + microRecall === 0
      ? null
      : (2 * microPrecision * microRecall) / (microPrecision + microRecall)

  return {
    microF1,
    macroF1: macroCount === 0 ? null : macroSum / macroCount,
    boundaryErrorMeanUs: mean(weights.boundaryErrorTotalUs, weights.boundaryErrorCount),
    boundaryErrorCount: weights.boundaryErrorCount,
    churnPerUs: ratio(weights.predictionChangeCount, weights.labelledDurationUs),
    meanDwellUs: mean(weights.dwellTotalUs, weights.dwellSegmentCount),
    abstentionPrecision: ratio(
      weights.abstentionTpUs,
      weights.abstentionTpUs + weights.abstentionFpUs
    ),
    abstentionRecall: ratio(
      weights.abstentionTpUs,
      weights.abstentionTpUs + weights.abstentionFnUs
    ),
    labelledDurationUs: weights.labelledDurationUs,
    uncoveredDurationUs: weights.uncoveredDurationUs
  }
}

function upperBound(predictions: ServiceUnderstandingPrediction[], serviceUs: number): number {
  let low = 0
  let high = predictions.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (predictions[middle]!.serviceUs <= serviceUs) low = middle + 1
    else high = middle
  }
  return low
}

function activePredictionAt(
  predictions: ServiceUnderstandingPrediction[],
  serviceUs: number
): ServiceUnderstandingPrediction | null {
  const index = upperBound(predictions, serviceUs)
  return index === 0 ? null : predictions[index - 1]!
}

function validatePredictions(predictions: ServiceUnderstandingPrediction[]): void {
  for (const [index, prediction] of predictions.entries()) {
    if (!Number.isFinite(prediction.serviceUs) || prediction.serviceUs < 0) {
      throw new Error(`prediction[${index}].serviceUs must be finite and non-negative`)
    }
    if (
      !Number.isFinite(prediction.confidence) ||
      prediction.confidence < 0 ||
      prediction.confidence > 1
    ) {
      throw new Error(`prediction[${index}].confidence must be in [0,1]`)
    }
  }
}

function scoreSegment(
  weights: PhaseMetricWeights,
  truth: ServicePhaseLabel,
  prediction: ServicePhaseLabel | null,
  durationUs: number
): void {
  if (durationUs <= 0) return

  const truthAbstain = truth === 'UNCERTAIN'

  // No active prediction: still a miss for named phases / abstention recall.
  if (prediction === null) {
    weights.uncoveredDurationUs += durationUs
    if (truthAbstain) {
      weights.abstentionFnUs += durationUs
    } else {
      weights.perPhaseFnUs[truth] = (weights.perPhaseFnUs[truth] ?? 0) + durationUs
    }
    return
  }

  const predAbstain = prediction === 'UNCERTAIN'

  if (truthAbstain && predAbstain) weights.abstentionTpUs += durationUs
  // Failed to abstain when truth is UNCERTAIN → FN (lyric / standard P/R).
  if (truthAbstain && !predAbstain) weights.abstentionFnUs += durationUs
  // Named truth but predicted UNCERTAIN → FP (false abstention).
  if (!truthAbstain && predAbstain) weights.abstentionFpUs += durationUs

  if (!truthAbstain && !predAbstain) {
    weights.classifiedDurationUs += durationUs
    if (truth === prediction) {
      weights.correctDurationUs += durationUs
      weights.perPhaseTpUs[truth] = (weights.perPhaseTpUs[truth] ?? 0) + durationUs
    } else {
      weights.perPhaseFnUs[truth] = (weights.perPhaseFnUs[truth] ?? 0) + durationUs
      weights.perPhaseFpUs[prediction] = (weights.perPhaseFpUs[prediction] ?? 0) + durationUs
    }
  }
}

function accumulateDwellAndChurn(
  weights: PhaseMetricWeights,
  predictions: ServiceUnderstandingPrediction[],
  groundTruth: GroundTruthPhaseInterval[]
): void {
  if (groundTruth.length === 0) return
  const spanStart = groundTruth[0]!.startServiceUs
  const spanEnd = groundTruth[groundTruth.length - 1]!.endServiceUs

  let previousPhase: ServicePhaseLabel | null = null
  let dwellStart = spanStart
  let cursor = spanStart
  let eventIndex = upperBound(predictions, spanStart)
  let prediction = eventIndex === 0 ? null : predictions[eventIndex - 1]!

  while (cursor < spanEnd) {
    const nextPredictionTime = predictions[eventIndex]?.serviceUs ?? spanEnd
    const segmentEnd = Math.min(nextPredictionTime, spanEnd)
    const phase = prediction?.phase ?? null
    if (phase !== null) {
      if (previousPhase === null) {
        previousPhase = phase
        dwellStart = cursor
      } else if (phase !== previousPhase) {
        weights.predictionChangeCount += 1
        weights.dwellTotalUs += cursor - dwellStart
        weights.dwellSegmentCount += 1
        previousPhase = phase
        dwellStart = cursor
      }
    }
    cursor = segmentEnd
    while (eventIndex < predictions.length && predictions[eventIndex]!.serviceUs === cursor) {
      prediction = predictions[eventIndex]!
      eventIndex += 1
    }
  }

  if (previousPhase !== null) {
    weights.dwellTotalUs += spanEnd - dwellStart
    weights.dwellSegmentCount += 1
  }
}

function accumulateBoundaryErrors(
  weights: PhaseMetricWeights,
  predictions: ServiceUnderstandingPrediction[],
  groundTruth: GroundTruthPhaseInterval[]
): void {
  for (let i = 1; i < groundTruth.length; i += 1) {
    const previous = groundTruth[i - 1]!
    const next = groundTruth[i]!
    if (previous.endServiceUs !== next.startServiceUs) continue
    if (previous.phase === next.phase) continue

    const boundary = next.startServiceUs
    let switchedAt: number | null = null
    const atBoundary = activePredictionAt(predictions, boundary)
    if (atBoundary?.phase === next.phase) {
      switchedAt = boundary
    } else {
      for (let index = upperBound(predictions, boundary); index < predictions.length; index += 1) {
        const prediction = predictions[index]!
        if (prediction.serviceUs >= next.endServiceUs) break
        if (prediction.phase === next.phase) {
          switchedAt = prediction.serviceUs
          break
        }
      }
    }

    weights.boundaryErrorCount += 1
    if (switchedAt === null) {
      weights.boundaryErrorTotalUs += next.endServiceUs - boundary
    } else {
      weights.boundaryErrorTotalUs += Math.abs(switchedAt - boundary)
    }
  }
}

export function scorePhaseCase(
  caseId: string,
  scenarioClass: ServiceUnderstandingScenarioClass,
  predictionsInput: ServiceUnderstandingPrediction[],
  groundTruth: GroundTruthPhaseInterval[],
  options: { processingLatencyMode?: ProcessingLatencyObservation['mode'] } = {}
): ServiceUnderstandingCaseMetrics {
  validatePredictions(predictionsInput)
  const predictions = predictionsInput
    .map((prediction, order) => ({ prediction, order }))
    .sort((a, b) => a.prediction.serviceUs - b.prediction.serviceUs || a.order - b.order)
    .map(({ prediction }) => prediction)

  const weights = emptyWeights()

  for (const interval of groundTruth) {
    const duration = interval.endServiceUs - interval.startServiceUs
    weights.labelledDurationUs += duration

    let eventIndex = upperBound(predictions, interval.startServiceUs)
    let prediction = eventIndex === 0 ? null : predictions[eventIndex - 1]!
    let segmentStart = interval.startServiceUs

    while (segmentStart < interval.endServiceUs) {
      const nextPredictionTime = predictions[eventIndex]?.serviceUs ?? interval.endServiceUs
      const segmentEnd = Math.min(nextPredictionTime, interval.endServiceUs)
      scoreSegment(weights, interval.phase, prediction?.phase ?? null, segmentEnd - segmentStart)
      segmentStart = segmentEnd
      while (
        eventIndex < predictions.length &&
        predictions[eventIndex]!.serviceUs === segmentStart
      ) {
        prediction = predictions[eventIndex]!
        eventIndex += 1
      }
    }
  }

  accumulateDwellAndChurn(weights, predictions, groundTruth)
  accumulateBoundaryErrors(weights, predictions, groundTruth)

  const latencies = predictions
    .map((prediction) => prediction.processingLatencyMs)
    .filter((latency): latency is number => latency !== null)

  return {
    version: SERVICE_UNDERSTANDING_METRICS_VERSION,
    semanticsId: SERVICE_UNDERSTANDING_SEMANTICS_ID,
    caseId,
    scenarioClass,
    weights,
    topic: stubTopicMetrics(),
    extraction: stubExtractionMetrics(),
    noteEvidence: stubNoteEvidenceMetrics(),
    resources: stubResourceMetrics(),
    observations: {
      processingLatency: processingLatencyObservation(
        latencies,
        options.processingLatencyMode ?? 'disabled'
      )
    },
    ...derivePhaseMetricValues(weights)
  }
}

export function aggregatePhaseMetrics(
  metrics: ServiceUnderstandingCaseMetrics[]
): ServiceUnderstandingAggregate {
  const weights = emptyWeights()
  const processingLatencies: number[] = []
  let processingLatencyMode: ProcessingLatencyObservation['mode'] = 'disabled'
  const ordered = [...metrics].sort((a, b) => a.caseId.localeCompare(b.caseId))

  for (const metric of ordered) {
    weights.labelledDurationUs += metric.weights.labelledDurationUs
    weights.uncoveredDurationUs += metric.weights.uncoveredDurationUs
    weights.classifiedDurationUs += metric.weights.classifiedDurationUs
    weights.correctDurationUs += metric.weights.correctDurationUs
    weights.abstentionTpUs += metric.weights.abstentionTpUs
    weights.abstentionFpUs += metric.weights.abstentionFpUs
    weights.abstentionFnUs += metric.weights.abstentionFnUs
    weights.boundaryErrorTotalUs += metric.weights.boundaryErrorTotalUs
    weights.boundaryErrorCount += metric.weights.boundaryErrorCount
    weights.predictionChangeCount += metric.weights.predictionChangeCount
    weights.dwellTotalUs += metric.weights.dwellTotalUs
    weights.dwellSegmentCount += metric.weights.dwellSegmentCount
    for (const phase of NAMED_SERVICE_PHASES) {
      weights.perPhaseTpUs[phase] =
        (weights.perPhaseTpUs[phase] ?? 0) + (metric.weights.perPhaseTpUs[phase] ?? 0)
      weights.perPhaseFpUs[phase] =
        (weights.perPhaseFpUs[phase] ?? 0) + (metric.weights.perPhaseFpUs[phase] ?? 0)
      weights.perPhaseFnUs[phase] =
        (weights.perPhaseFnUs[phase] ?? 0) + (metric.weights.perPhaseFnUs[phase] ?? 0)
    }
    processingLatencies.push(...metric.observations.processingLatency.samplesMs)
    if (metric.observations.processingLatency.mode === 'runtime') processingLatencyMode = 'runtime'
  }

  return {
    version: SERVICE_UNDERSTANDING_METRICS_VERSION,
    semanticsId: SERVICE_UNDERSTANDING_SEMANTICS_ID,
    caseCount: metrics.length,
    weights,
    topic: aggregateTopicMetrics(ordered.map((metric) => metric.topic)),
    extraction: aggregateExtractionMetrics(ordered.map((metric) => metric.extraction)),
    noteEvidence: aggregateNoteEvidenceMetrics(ordered.map((metric) => metric.noteEvidence)),
    resources: aggregateResourceMetrics(ordered.map((metric) => metric.resources)),
    observations: {
      processingLatency: processingLatencyObservation(processingLatencies, processingLatencyMode)
    },
    ...derivePhaseMetricValues(weights)
  }
}
