import type { LyricFollowingReport } from '../../../src/shared/lyricTracking/replay/types.ts'

export interface LyricFollowingThresholds {
  version: number
  trackerId: string
  aggregate: {
    maxFalseAdvanceCount: number
    minAbstentionRate: number
    minLineAccuracy: number
    minSlideAccuracy: number
    minConfidenceCalibration: number
    maxMatchLatencyP95Ms: number
    maxMeanReacquisitionMs: number
  }
}

export function evaluateThresholds(
  report: LyricFollowingReport,
  thresholds: LyricFollowingThresholds
): { ok: boolean; failures: string[] } {
  const failures: string[] = []
  const a = report.aggregate
  const t = thresholds.aggregate

  if ((a.falseAdvanceCount ?? 0) > t.maxFalseAdvanceCount) {
    failures.push(`falseAdvanceCount ${a.falseAdvanceCount} > max ${t.maxFalseAdvanceCount}`)
  }
  if ((a.abstentionRate ?? 0) < t.minAbstentionRate) {
    failures.push(`abstentionRate ${a.abstentionRate} < min ${t.minAbstentionRate}`)
  }
  if ((a.lineAccuracy ?? 0) < t.minLineAccuracy) {
    failures.push(`lineAccuracy ${a.lineAccuracy} < min ${t.minLineAccuracy}`)
  }
  if ((a.slideAccuracy ?? 0) < t.minSlideAccuracy) {
    failures.push(`slideAccuracy ${a.slideAccuracy} < min ${t.minSlideAccuracy}`)
  }
  if ((a.confidenceCalibration ?? 0) < t.minConfidenceCalibration) {
    failures.push(
      `confidenceCalibration ${a.confidenceCalibration} < min ${t.minConfidenceCalibration}`
    )
  }
  if ((a.matchLatencyP95Ms ?? 0) > t.maxMatchLatencyP95Ms) {
    failures.push(`matchLatencyP95Ms ${a.matchLatencyP95Ms} > max ${t.maxMatchLatencyP95Ms}`)
  }
  if ((a.meanReacquisitionMs ?? 0) > t.maxMeanReacquisitionMs) {
    failures.push(`meanReacquisitionMs ${a.meanReacquisitionMs} > max ${t.maxMeanReacquisitionMs}`)
  }

  return { ok: failures.length === 0, failures }
}
