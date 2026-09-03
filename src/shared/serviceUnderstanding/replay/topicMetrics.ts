import type {
  GroundTruthTopicInterval,
  ServiceUnderstandingPrediction,
  TopicMetricValues
} from './types'

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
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

function predictedTopicBoundaries(predictions: ServiceUnderstandingPrediction[]): number[] {
  const boundaries: number[] = []
  let previous: string | null | undefined
  for (const prediction of predictions) {
    if (previous === undefined) {
      previous = prediction.topicId
      continue
    }
    if (prediction.topicId !== previous) {
      boundaries.push(prediction.serviceUs)
      previous = prediction.topicId
    }
  }
  return boundaries
}

/**
 * Simple topic boundary F1 + duration-weighted label accuracy.
 * Returns nulls when groundTruthTopics is empty/absent.
 */
export function scoreTopicCase(
  groundTruthTopics: GroundTruthTopicInterval[] | undefined,
  predictionsInput: ServiceUnderstandingPrediction[]
): TopicMetricValues {
  const groundTruth = groundTruthTopics ?? []
  if (groundTruth.length === 0) {
    return { boundaryF1: null, labelAccuracy: null }
  }

  const predictions = [...predictionsInput].sort((a, b) => a.serviceUs - b.serviceUs || 0)

  const truthBoundaries = groundTruth.slice(1).map((interval) => interval.startServiceUs)
  const predictedBoundaries = predictedTopicBoundaries(predictions)

  let matched = 0
  const usedPredicted = new Set<number>()
  for (const truthBoundary of truthBoundaries) {
    let bestIndex = -1
    let bestDistance = Number.POSITIVE_INFINITY
    for (const [index, predicted] of predictedBoundaries.entries()) {
      if (usedPredicted.has(index)) continue
      const distance = Math.abs(predicted - truthBoundary)
      if (distance < bestDistance) {
        bestDistance = distance
        bestIndex = index
      }
    }
    // Exact µs match for synthetic corpus; zero-tolerance keeps scoring deterministic.
    if (bestIndex >= 0 && bestDistance === 0) {
      matched += 1
      usedPredicted.add(bestIndex)
    }
  }

  const precision =
    predictedBoundaries.length === 0
      ? truthBoundaries.length === 0
        ? null
        : 0
      : matched / predictedBoundaries.length
  const recall =
    truthBoundaries.length === 0
      ? predictedBoundaries.length === 0
        ? null
        : 0
      : matched / truthBoundaries.length
  // Complete miss (truth boundaries, no predictions) → 0, not N/A.
  const boundaryF1 =
    precision === null || recall === null
      ? null
      : precision + recall === 0
        ? 0
        : (2 * precision * recall) / (precision + recall)

  let correctUs = 0
  let labelledUs = 0
  for (const interval of groundTruth) {
    const duration = interval.endServiceUs - interval.startServiceUs
    if (duration <= 0) continue
    labelledUs += duration
    let eventIndex = upperBound(predictions, interval.startServiceUs)
    let topicId = eventIndex === 0 ? null : predictions[eventIndex - 1]!.topicId
    let segmentStart = interval.startServiceUs
    while (segmentStart < interval.endServiceUs) {
      const nextPredictionTime = predictions[eventIndex]?.serviceUs ?? interval.endServiceUs
      const segmentEnd = Math.min(nextPredictionTime, interval.endServiceUs)
      const segmentDuration = segmentEnd - segmentStart
      if (topicId === interval.topicId) correctUs += segmentDuration
      segmentStart = segmentEnd
      while (
        eventIndex < predictions.length &&
        predictions[eventIndex]!.serviceUs === segmentStart
      ) {
        topicId = predictions[eventIndex]!.topicId
        eventIndex += 1
      }
    }
  }

  return {
    boundaryF1,
    labelAccuracy: ratio(correctUs, labelledUs)
  }
}

export function aggregateTopicMetrics(values: TopicMetricValues[]): TopicMetricValues {
  const boundarySamples = values
    .map((value) => value.boundaryF1)
    .filter((value): value is number => value !== null)
  const labelSamples = values
    .map((value) => value.labelAccuracy)
    .filter((value): value is number => value !== null)
  return {
    boundaryF1:
      boundarySamples.length === 0
        ? null
        : boundarySamples.reduce((sum, value) => sum + value, 0) / boundarySamples.length,
    labelAccuracy:
      labelSamples.length === 0
        ? null
        : labelSamples.reduce((sum, value) => sum + value, 0) / labelSamples.length
  }
}
