import type {
  CalibrationBin,
  CensoredAttempt,
  GroundTruthInterval,
  GroundTruthPosition,
  LyricFollowingAggregate,
  LyricFollowingMetrics,
  LyricFollowingMetricValues,
  LyricFollowingMetricWeights,
  LyricFollowingScenarioClass,
  ProcessingLatencyObservation,
  TrackerPrediction
} from './types'
import { LYRIC_FOLLOWING_METRICS_VERSION, LYRIC_FOLLOWING_SEMANTICS_ID } from './types'

const TRUTH_ABSTENTION = new Set(['AD_LIB', 'INSTRUMENTAL', 'UNCERTAIN'])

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

function positionMatches(
  prediction: TrackerPrediction,
  acceptable: GroundTruthPosition[],
  level: 'occurrence' | 'slide' | 'line'
): boolean {
  if (prediction.state !== 'TRACKING') return false
  const key = level === 'occurrence' ? 'occurrenceId' : level === 'slide' ? 'slideId' : 'lineId'
  return acceptable.some((position) => Boolean(position[key] && prediction[key] === position[key]))
}

function acceptableLinesOverlap(a: GroundTruthPosition[], b: GroundTruthPosition[]): boolean {
  const lines = new Set(a.map((position) => position.lineId).filter(Boolean))
  return b.some((position) => Boolean(position.lineId && lines.has(position.lineId)))
}

function emptyWeights(): LyricFollowingMetricWeights {
  return {
    labelledDurationMs: 0,
    trackingDurationMs: 0,
    validTrackingDurationMs: 0,
    sectionCorrectDurationMs: 0,
    slideCorrectDurationMs: 0,
    lineCorrectDurationMs: 0,
    trackingUncoveredDurationMs: 0,
    abstentionEligibleDurationMs: 0,
    abstentionTpMs: 0,
    abstentionFpMs: 0,
    abstentionFnMs: 0,
    abstentionUncoveredDurationMs: 0,
    excludedReacquiringDurationMs: 0,
    calibrationEligibleDurationMs: 0,
    calibrationWeightMs: 0,
    calibrationUncoveredDurationMs: 0,
    calibrationSquaredErrorWeight: 0,
    transitionAttempts: 0,
    transitionSuccesses: 0,
    transitionSuccessLatencyTotalMs: 0,
    recoveryAttempts: 0,
    recoverySuccesses: 0,
    recoverySuccessLatencyTotalMs: 0
  }
}

function emptyBins(): CalibrationBin[] {
  return Array.from({ length: 10 }, (_, index) => ({
    lower: index / 10,
    upper: (index + 1) / 10,
    upperInclusive: index === 9,
    weightMs: 0,
    correctWeightMs: 0,
    confidenceWeightMs: 0,
    accuracy: null,
    meanConfidence: null
  }))
}

function finalizeBins(bins: CalibrationBin[]): CalibrationBin[] {
  return bins.map((bin) => ({
    ...bin,
    accuracy: ratio(bin.correctWeightMs, bin.weightMs),
    meanConfidence: ratio(bin.confidenceWeightMs, bin.weightMs)
  }))
}

export function deriveMetricValues(
  weights: LyricFollowingMetricWeights,
  bins: CalibrationBin[],
  falseAdvanceCount: number,
  falseMatchCount: number
): LyricFollowingMetricValues {
  const eceWeight = bins.reduce((sum, bin) => {
    if (bin.weightMs === 0) return sum
    return (
      sum +
      Math.abs(bin.correctWeightMs / bin.weightMs - bin.confidenceWeightMs / bin.weightMs) *
        bin.weightMs
    )
  }, 0)
  return {
    sectionAccuracy: ratio(weights.sectionCorrectDurationMs, weights.trackingDurationMs),
    slideAccuracy: ratio(weights.slideCorrectDurationMs, weights.trackingDurationMs),
    lineAccuracy: ratio(weights.lineCorrectDurationMs, weights.trackingDurationMs),
    trackingCoverage: ratio(weights.validTrackingDurationMs, weights.trackingDurationMs),
    abstentionPrecision: ratio(
      weights.abstentionTpMs,
      weights.abstentionTpMs + weights.abstentionFpMs
    ),
    abstentionRecall: ratio(
      weights.abstentionTpMs,
      weights.abstentionTpMs + weights.abstentionFnMs
    ),
    transitionSuccessRate: ratio(weights.transitionSuccesses, weights.transitionAttempts),
    recoverySuccessRate: ratio(weights.recoverySuccesses, weights.recoveryAttempts),
    transitionLatencyMeanMs: mean(
      weights.transitionSuccessLatencyTotalMs,
      weights.transitionSuccesses
    ),
    recoveryLatencyMeanMs: mean(weights.recoverySuccessLatencyTotalMs, weights.recoverySuccesses),
    brierScore: ratio(weights.calibrationSquaredErrorWeight, weights.calibrationWeightMs),
    expectedCalibrationError: ratio(eceWeight, weights.calibrationWeightMs),
    calibrationCoverage: ratio(weights.calibrationWeightMs, weights.calibrationEligibleDurationMs),
    falseAdvanceCount,
    falseMatchCount
  }
}

function processingLatencyObservation(
  samplesMs: number[],
  mode: ProcessingLatencyObservation['mode'] = 'runtime'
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

function validatePredictions(predictions: TrackerPrediction[]): void {
  for (const [index, prediction] of predictions.entries()) {
    if (!Number.isFinite(prediction.tMs) || prediction.tMs < 0) {
      throw new Error(`prediction[${index}].tMs must be finite and non-negative`)
    }
    if (
      !Number.isFinite(prediction.confidence) ||
      prediction.confidence < 0 ||
      prediction.confidence > 1
    ) {
      throw new Error(`prediction[${index}].confidence must be in [0,1]`)
    }
    if (
      prediction.processingLatencyMs !== null &&
      (!Number.isFinite(prediction.processingLatencyMs) || prediction.processingLatencyMs < 0)
    ) {
      throw new Error(`prediction[${index}].processingLatencyMs must be finite and non-negative`)
    }
  }
}

function upperBound(predictions: TrackerPrediction[], tMs: number): number {
  let low = 0
  let high = predictions.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (predictions[middle]!.tMs <= tMs) low = middle + 1
    else high = middle
  }
  return low
}

function lowerBound(predictions: TrackerPrediction[], tMs: number): number {
  let low = 0
  let high = predictions.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (predictions[middle]!.tMs < tMs) low = middle + 1
    else high = middle
  }
  return low
}

function activePredictionAt(
  predictions: TrackerPrediction[],
  tMs: number
): TrackerPrediction | null {
  const index = upperBound(predictions, tMs)
  return index === 0 ? null : predictions[index - 1]!
}

function isSuccessfulAttempt(
  prediction: TrackerPrediction | null,
  acceptable: GroundTruthInterval['acceptable']
): prediction is TrackerPrediction {
  return (
    prediction !== null &&
    prediction.state === 'TRACKING' &&
    positionMatches(prediction, acceptable, 'line')
  )
}

/**
 * Piecewise-constant attempts: the prediction active at interval.startMs counts
 * (latency 0). Later events through endMs inclusive can succeed after that.
 */
function findAttempt(
  intervalIndex: number,
  interval: GroundTruthInterval,
  predictions: TrackerPrediction[]
): CensoredAttempt {
  const atStart = activePredictionAt(predictions, interval.startMs)
  if (isSuccessfulAttempt(atStart, interval.acceptable)) {
    return {
      intervalIndex,
      startMs: interval.startMs,
      censorMs: interval.endMs,
      outcome: 'success',
      latencyMs: 0
    }
  }

  let recovered: TrackerPrediction | undefined
  for (let index = upperBound(predictions, interval.startMs); index < predictions.length; index++) {
    const prediction = predictions[index]!
    if (prediction.tMs > interval.endMs) break
    if (isSuccessfulAttempt(prediction, interval.acceptable)) {
      recovered = prediction
      break
    }
  }
  return {
    intervalIndex,
    startMs: interval.startMs,
    censorMs: interval.endMs,
    outcome: recovered ? 'success' : 'right_censored',
    latencyMs: recovered ? recovered.tMs - interval.startMs : null
  }
}

export function scoreCase(
  caseId: string,
  scenarioClass: LyricFollowingScenarioClass,
  predictionsInput: TrackerPrediction[],
  groundTruth: GroundTruthInterval[],
  options: { processingLatencyMode?: ProcessingLatencyObservation['mode'] } = {}
): LyricFollowingMetrics {
  validatePredictions(predictionsInput)
  const predictions = predictionsInput
    .map((prediction, order) => ({ prediction, order }))
    .sort((a, b) => a.prediction.tMs - b.prediction.tMs || a.order - b.order)
    .map(({ prediction }) => prediction)
  const weights = emptyWeights()
  const bins = emptyBins()
  const transitionRecords: CensoredAttempt[] = []
  const recoveryRecords: CensoredAttempt[] = []
  let falseAdvanceCount = 0
  let falseMatchCount = 0

  for (const [intervalIndex, interval] of groundTruth.entries()) {
    const duration = interval.endMs - interval.startMs
    weights.labelledDurationMs += duration
    if (interval.state === 'REACQUIRING') {
      weights.excludedReacquiringDurationMs += duration
      const attempt = findAttempt(intervalIndex, interval, predictions)
      recoveryRecords.push(attempt)
      weights.recoveryAttempts += 1
      if (attempt.outcome === 'success') {
        weights.recoverySuccesses += 1
        weights.recoverySuccessLatencyTotalMs += attempt.latencyMs!
      }
      continue
    }

    const isTracking = interval.state === 'TRACKING'
    const isTruthAbstention = TRUTH_ABSTENTION.has(interval.state)
    if (isTracking) weights.trackingDurationMs += duration
    if (isTracking || isTruthAbstention) {
      weights.abstentionEligibleDurationMs += duration
      weights.calibrationEligibleDurationMs += duration
    }

    let priorWrongTracking = false
    let eventIndex = upperBound(predictions, interval.startMs)
    let prediction = eventIndex === 0 ? null : predictions[eventIndex - 1]!
    let segmentStart = interval.startMs
    while (segmentStart < interval.endMs) {
      const nextPredictionTime = predictions[eventIndex]?.tMs ?? interval.endMs
      const segmentEnd = Math.min(nextPredictionTime, interval.endMs)
      const segmentDuration = segmentEnd - segmentStart
      if (!prediction) {
        if (isTracking) weights.trackingUncoveredDurationMs += segmentDuration
        if (isTracking || isTruthAbstention) {
          weights.abstentionUncoveredDurationMs += segmentDuration
          weights.calibrationUncoveredDurationMs += segmentDuration
        }
      } else if (isTracking) {
        const validPosition =
          prediction.state === 'TRACKING' &&
          Boolean(prediction.occurrenceId || prediction.slideId || prediction.lineId)
        const lineCorrect = positionMatches(prediction, interval.acceptable, 'line')
        if (validPosition) weights.validTrackingDurationMs += segmentDuration
        if (positionMatches(prediction, interval.acceptable, 'occurrence')) {
          weights.sectionCorrectDurationMs += segmentDuration
        }
        if (positionMatches(prediction, interval.acceptable, 'slide')) {
          weights.slideCorrectDurationMs += segmentDuration
        }
        if (lineCorrect) weights.lineCorrectDurationMs += segmentDuration
        const wrongTracking = prediction.state === 'TRACKING' && !lineCorrect
        if (wrongTracking && !priorWrongTracking) falseMatchCount += 1
        priorWrongTracking = wrongTracking
      }

      if (prediction) {
        const predictedAbstention = prediction.state !== 'TRACKING'
        if (isTruthAbstention && predictedAbstention) weights.abstentionTpMs += segmentDuration
        if (isTruthAbstention && !predictedAbstention) weights.abstentionFnMs += segmentDuration
        if (isTracking && predictedAbstention) weights.abstentionFpMs += segmentDuration

        const actuallyCorrect = isTracking
          ? positionMatches(prediction, interval.acceptable, 'line')
          : predictedAbstention
        const correctness = actuallyCorrect ? 1 : 0
        weights.calibrationWeightMs += segmentDuration
        weights.calibrationSquaredErrorWeight +=
          (prediction.confidence - correctness) ** 2 * segmentDuration
        const binIndex = Math.min(9, Math.floor(prediction.confidence * 10))
        const bin = bins[binIndex]!
        bin.weightMs += segmentDuration
        bin.correctWeightMs += correctness * segmentDuration
        bin.confidenceWeightMs += prediction.confidence * segmentDuration
      }
      segmentStart = segmentEnd
      while (eventIndex < predictions.length && predictions[eventIndex]!.tMs === segmentStart) {
        prediction = predictions[eventIndex]!
        eventIndex += 1
      }
    }

    if (isTracking && intervalIndex > 0) {
      const previous = groundTruth[intervalIndex - 1]!
      if (
        previous.state === 'TRACKING' &&
        previous.endMs === interval.startMs &&
        !acceptableLinesOverlap(previous.acceptable, interval.acceptable)
      ) {
        const attempt = findAttempt(intervalIndex, interval, predictions)
        transitionRecords.push(attempt)
        weights.transitionAttempts += 1
        if (attempt.outcome === 'success') {
          weights.transitionSuccesses += 1
          weights.transitionSuccessLatencyTotalMs += attempt.latencyMs!
        }
        let advancedEarly = false
        for (
          let index = lowerBound(predictions, previous.startMs);
          index < predictions.length && predictions[index]!.tMs < interval.startMs;
          index++
        ) {
          if (positionMatches(predictions[index]!, interval.acceptable, 'line')) {
            advancedEarly = true
            break
          }
        }
        if (advancedEarly) {
          falseAdvanceCount += 1
        }
      }
    }
  }

  const latencies = predictions
    .map((prediction) => prediction.processingLatencyMs)
    .filter((latency): latency is number => latency !== null)
  const finalizedBins = finalizeBins(bins)
  return {
    version: LYRIC_FOLLOWING_METRICS_VERSION,
    semanticsId: LYRIC_FOLLOWING_SEMANTICS_ID,
    caseId,
    scenarioClass,
    scoringEvidence: {
      caseId,
      scenarioClass,
      predictions,
      groundTruth
    },
    weights,
    transitionRecords,
    recoveryRecords,
    calibrationBins: finalizedBins,
    observations: {
      processingLatency: processingLatencyObservation(
        latencies,
        options.processingLatencyMode ?? 'runtime'
      )
    },
    ...deriveMetricValues(weights, finalizedBins, falseAdvanceCount, falseMatchCount)
  }
}

export function aggregateMetrics(metrics: LyricFollowingMetrics[]): LyricFollowingAggregate {
  const weights = emptyWeights()
  const bins = emptyBins()
  let falseAdvanceCount = 0
  let falseMatchCount = 0
  const processingLatencies: number[] = []
  let processingLatencyMode: ProcessingLatencyObservation['mode'] = 'disabled'
  for (const metric of [...metrics].sort((a, b) => a.caseId.localeCompare(b.caseId))) {
    for (const key of Object.keys(weights) as (keyof LyricFollowingMetricWeights)[]) {
      weights[key] += metric.weights[key]
    }
    metric.calibrationBins.forEach((bin, index) => {
      bins[index]!.weightMs += bin.weightMs
      bins[index]!.correctWeightMs += bin.correctWeightMs
      bins[index]!.confidenceWeightMs += bin.confidenceWeightMs
    })
    falseAdvanceCount += metric.falseAdvanceCount
    falseMatchCount += metric.falseMatchCount
    processingLatencies.push(...metric.observations.processingLatency.samplesMs)
    if (metric.observations.processingLatency.mode === 'runtime') processingLatencyMode = 'runtime'
  }
  const finalizedBins = finalizeBins(bins)
  return {
    version: LYRIC_FOLLOWING_METRICS_VERSION,
    semanticsId: LYRIC_FOLLOWING_SEMANTICS_ID,
    caseCount: metrics.length,
    weights,
    calibrationBins: finalizedBins,
    observations: {
      processingLatency: processingLatencyObservation(processingLatencies, processingLatencyMode)
    },
    ...deriveMetricValues(weights, finalizedBins, falseAdvanceCount, falseMatchCount)
  }
}
