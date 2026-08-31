import type {
  GroundTruthInterval,
  GroundTruthPosition,
  IntervalScore,
  LyricFollowingMetrics,
  LyricFollowingState,
  TrackerPrediction
} from './types'
import { LYRIC_FOLLOWING_REPORT_VERSION } from './types'

function predictionAt(predictions: TrackerPrediction[], tMs: number): TrackerPrediction | null {
  const sorted = [...predictions].sort((a, b) => a.tMs - b.tMs)
  let latest: TrackerPrediction | null = null
  for (const prediction of sorted) {
    if (prediction.tMs <= tMs) latest = prediction
    else break
  }
  return latest
}

function positionMatches(
  prediction: TrackerPrediction,
  acceptable: GroundTruthPosition[],
  level: 'occurrence' | 'slide' | 'line'
): boolean {
  if (prediction.state !== 'TRACKING') return false
  return acceptable.some((pos) => {
    if (level === 'line') return Boolean(pos.lineId && prediction.lineId === pos.lineId)
    if (level === 'slide') return Boolean(pos.slideId && prediction.slideId === pos.slideId)
    return Boolean(pos.occurrenceId && prediction.occurrenceId === pos.occurrenceId)
  })
}

function abstained(state: LyricFollowingState, prediction: TrackerPrediction): boolean {
  if (state === 'UNCERTAIN' || state === 'INSTRUMENTAL') {
    return prediction.state === 'UNCERTAIN' || prediction.state === 'INSTRUMENTAL'
  }
  if (state === 'AD_LIB') {
    return prediction.state === 'AD_LIB' || prediction.state === 'UNCERTAIN'
  }
  return false
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

export function scoreCase(
  caseId: string,
  predictions: TrackerPrediction[],
  groundTruth: GroundTruthInterval[]
): LyricFollowingMetrics {
  const intervalScores: IntervalScore[] = []
  let trackingIntervals = 0
  let sectionHits = 0
  let slideHits = 0
  let lineHits = 0
  let abstentionTargets = 0
  let abstentionHits = 0
  let falseAdvanceCount = 0
  let falseMatchCount = 0
  const transitionLatencies: number[] = []
  const reacquisitionLatencies: number[] = []
  const processingLatencies = predictions.map((p) => p.processingLatencyMs)
  const calibrationErrors: number[] = []

  for (let i = 0; i < groundTruth.length; i += 1) {
    const interval = groundTruth[i]!
    const sample = predictionAt(predictions, interval.endMs)
    if (!sample) continue

    const sectionCorrect =
      interval.state !== 'TRACKING' || positionMatches(sample, interval.acceptable, 'occurrence')
    const slideCorrect =
      interval.state !== 'TRACKING' || positionMatches(sample, interval.acceptable, 'slide')
    const lineCorrect =
      interval.state !== 'TRACKING' || positionMatches(sample, interval.acceptable, 'line')
    const didAbstain = abstained(interval.state, sample)

    intervalScores.push({
      caseId,
      intervalIndex: i,
      state: interval.state,
      startMs: interval.startMs,
      endMs: interval.endMs,
      sectionCorrect,
      slideCorrect,
      lineCorrect,
      abstained: didAbstain
    })

    if (interval.state === 'TRACKING') {
      trackingIntervals += 1
      if (sectionCorrect) sectionHits += 1
      if (slideCorrect) slideHits += 1
      if (lineCorrect) lineHits += 1
      if (!lineCorrect && sample.state === 'TRACKING') falseMatchCount += 1
    } else {
      abstentionTargets += 1
      if (didAbstain) abstentionHits += 1
    }

    if (interval.state === 'TRACKING' && i > 0) {
      const prev = groundTruth[i - 1]!
      if (
        prev.state === 'TRACKING' &&
        prev.acceptable[0]?.lineId !== interval.acceptable[0]?.lineId
      ) {
        const transitionAt = interval.startMs
        const firstCorrect = predictions.find(
          (p) => p.tMs >= transitionAt && positionMatches(p, interval.acceptable, 'line')
        )
        if (firstCorrect) transitionLatencies.push(firstCorrect.tMs - transitionAt)
        const earlyAdvance = predictions.find(
          (p) =>
            p.tMs >= prev.startMs &&
            p.tMs < transitionAt &&
            p.state === 'TRACKING' &&
            positionMatches(p, interval.acceptable, 'line')
        )
        if (earlyAdvance) falseAdvanceCount += 1
      }
    }

    if (interval.state === 'REACQUIRING') {
      const reacquireAt = interval.startMs
      const recovered = predictions.find(
        (p) =>
          p.tMs >= reacquireAt &&
          p.tMs <= interval.endMs &&
          p.state === 'TRACKING' &&
          positionMatches(p, interval.acceptable, 'line')
      )
      if (recovered) reacquisitionLatencies.push(recovered.tMs - reacquireAt)
    }

    const expectedCorrect = interval.state === 'TRACKING' ? 1 : didAbstain ? 1 : 0
    calibrationErrors.push(Math.abs(sample.confidence - expectedCorrect))
  }

  return {
    version: LYRIC_FOLLOWING_REPORT_VERSION,
    caseId,
    sectionAccuracy: trackingIntervals ? sectionHits / trackingIntervals : 1,
    slideAccuracy: trackingIntervals ? slideHits / trackingIntervals : 1,
    lineAccuracy: trackingIntervals ? lineHits / trackingIntervals : 1,
    trackingCoverage: trackingIntervals ? lineHits / trackingIntervals : 1,
    abstentionRate: abstentionTargets ? abstentionHits / abstentionTargets : 1,
    falseAdvanceCount,
    falseMatchCount,
    meanTransitionLatencyMs: mean(transitionLatencies),
    meanReacquisitionMs: mean(reacquisitionLatencies),
    meanProcessingLatencyMs: mean(processingLatencies),
    confidenceCalibration: calibrationErrors.length ? 1 - mean(calibrationErrors) : 1,
    intervalScores
  }
}

export function aggregateMetrics(
  metrics: LyricFollowingMetrics[]
): Omit<LyricFollowingMetrics, 'caseId' | 'intervalScores'> {
  const count = metrics.length || 1
  const sum = metrics.reduce(
    (acc, m) => ({
      sectionAccuracy: acc.sectionAccuracy + m.sectionAccuracy,
      slideAccuracy: acc.slideAccuracy + m.slideAccuracy,
      lineAccuracy: acc.lineAccuracy + m.lineAccuracy,
      trackingCoverage: acc.trackingCoverage + m.trackingCoverage,
      abstentionRate: acc.abstentionRate + m.abstentionRate,
      falseAdvanceCount: acc.falseAdvanceCount + m.falseAdvanceCount,
      falseMatchCount: acc.falseMatchCount + m.falseMatchCount,
      meanTransitionLatencyMs: acc.meanTransitionLatencyMs + m.meanTransitionLatencyMs,
      meanReacquisitionMs: acc.meanReacquisitionMs + m.meanReacquisitionMs,
      meanProcessingLatencyMs: acc.meanProcessingLatencyMs + m.meanProcessingLatencyMs,
      confidenceCalibration: acc.confidenceCalibration + m.confidenceCalibration
    }),
    {
      sectionAccuracy: 0,
      slideAccuracy: 0,
      lineAccuracy: 0,
      trackingCoverage: 0,
      abstentionRate: 0,
      falseAdvanceCount: 0,
      falseMatchCount: 0,
      meanTransitionLatencyMs: 0,
      meanReacquisitionMs: 0,
      meanProcessingLatencyMs: 0,
      confidenceCalibration: 0
    }
  )

  return {
    version: LYRIC_FOLLOWING_REPORT_VERSION,
    sectionAccuracy: sum.sectionAccuracy / count,
    slideAccuracy: sum.slideAccuracy / count,
    lineAccuracy: sum.lineAccuracy / count,
    trackingCoverage: sum.trackingCoverage / count,
    abstentionRate: sum.abstentionRate / count,
    falseAdvanceCount: sum.falseAdvanceCount,
    falseMatchCount: sum.falseMatchCount,
    meanTransitionLatencyMs: sum.meanTransitionLatencyMs / count,
    meanReacquisitionMs: sum.meanReacquisitionMs / count,
    meanProcessingLatencyMs: sum.meanProcessingLatencyMs / count,
    confidenceCalibration: sum.confidenceCalibration / count
  }
}
