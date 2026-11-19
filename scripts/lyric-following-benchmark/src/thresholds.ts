import { z } from 'zod'
import {
  LYRIC_FOLLOWING_METRICS_VERSION,
  LYRIC_FOLLOWING_REPORT_VERSION,
  LYRIC_FOLLOWING_SCENARIO_CLASSES,
  LYRIC_FOLLOWING_SEMANTICS_ID,
  LYRIC_FOLLOWING_THRESHOLD_VERSION,
  type LyricFollowingAggregate,
  type LyricFollowingReport,
  type LyricFollowingScenarioClass
} from '../../../tests/harnesses/lyricTracking/replay/types.ts'
import { lyricFollowingReportSchema } from '../../../tests/harnesses/lyricTracking/replay/report.ts'

const minimumsSchema = z
  .object({
    minCaseCount: z.number().int().nonnegative(),
    minLabelledDurationMs: z.number().nonnegative(),
    minTrackingDurationMs: z.number().nonnegative(),
    minAbstentionDurationMs: z.number().nonnegative(),
    minCalibrationWeightMs: z.number().nonnegative(),
    minTransitionAttempts: z.number().int().nonnegative(),
    minRecoveryAttempts: z.number().int().nonnegative(),
    minProcessingLatencySamples: z.number().int().nonnegative()
  })
  .strict()

const gatesSchema = z
  .object({
    minLineAccuracy: z.number().min(0).max(1),
    minTrackingCoverage: z.number().min(0).max(1),
    minAbstentionPrecision: z.number().min(0).max(1),
    minAbstentionRecall: z.number().min(0).max(1),
    minTransitionSuccessRate: z.number().min(0).max(1),
    minRecoverySuccessRate: z.number().min(0).max(1),
    minCalibrationCoverage: z.number().min(0).max(1),
    maxBrierScore: z.number().min(0).max(1),
    maxExpectedCalibrationError: z.number().min(0).max(1),
    maxFalseAdvanceCount: z.number().int().nonnegative(),
    maxFalseMatchCount: z.number().int().nonnegative(),
    maxProcessingLatencyP95Ms: z.number().nonnegative()
  })
  .strict()

const caseIdentitySchema = z
  .object({
    caseId: z.string().min(1),
    scenarioClass: z.enum(LYRIC_FOLLOWING_SCENARIO_CLASSES)
  })
  .strict()

const thresholdsSchema = z
  .object({
    version: z.literal(LYRIC_FOLLOWING_THRESHOLD_VERSION),
    reportVersion: z.literal(LYRIC_FOLLOWING_REPORT_VERSION),
    metricsVersion: z.literal(LYRIC_FOLLOWING_METRICS_VERSION),
    semanticsId: z.literal(LYRIC_FOLLOWING_SEMANTICS_ID),
    trackerId: z.string().min(1),
    evidenceDesignation: z.enum(['synthetic-regression', 'field-evaluation']),
    /**
     * Fixture-bound case identities. Report parsing only checks internal consistency;
     * these identities are the external anchor that prevents coordinated label forgery from
     * passing synthetic regression gates.
     */
    expectedCaseIdentities: z.array(caseIdentitySchema).min(1),
    minimums: minimumsSchema,
    perScenarioMinimums: z.record(z.enum(LYRIC_FOLLOWING_SCENARIO_CLASSES), minimumsSchema),
    gates: gatesSchema
  })
  .strict()
  .superRefine((thresholds, context) => {
    const ids = thresholds.expectedCaseIdentities.map((identity) => identity.caseId)
    const sorted = [...ids].sort((a, b) => a.localeCompare(b))
    if (new Set(ids).size !== ids.length || ids.some((id, index) => id !== sorted[index])) {
      context.addIssue({
        code: 'custom',
        path: ['expectedCaseIdentities'],
        message: 'expectedCaseIdentities must be unique and lexically sorted by caseId'
      })
    }
  })

export type LyricFollowingThresholds = z.infer<typeof thresholdsSchema>

export function parseThresholds(raw: unknown): LyricFollowingThresholds {
  return thresholdsSchema.parse(raw)
}

function checkMinimums(
  label: string,
  aggregate: LyricFollowingAggregate | undefined,
  minimums: z.infer<typeof minimumsSchema>,
  failures: string[],
  requireRuntimeLatency: boolean
): void {
  if (!aggregate) {
    failures.push(`${label}: aggregate missing`)
    return
  }
  const actual = {
    minCaseCount: aggregate.caseCount,
    minLabelledDurationMs: aggregate.weights.labelledDurationMs,
    minTrackingDurationMs: aggregate.weights.trackingDurationMs,
    minAbstentionDurationMs:
      aggregate.weights.abstentionEligibleDurationMs - aggregate.weights.trackingDurationMs,
    minCalibrationWeightMs: aggregate.weights.calibrationWeightMs,
    minTransitionAttempts: aggregate.weights.transitionAttempts,
    minRecoveryAttempts: aggregate.weights.recoveryAttempts,
    minProcessingLatencySamples: aggregate.observations.processingLatency.sampleCount
  }
  for (const key of Object.keys(minimums) as (keyof typeof minimums)[]) {
    if (key === 'minProcessingLatencySamples' && !requireRuntimeLatency) continue
    if (actual[key] < minimums[key]) {
      failures.push(`${label}.${key}: ${actual[key]} < ${minimums[key]}`)
    }
  }
}

export function evaluateThresholds(
  rawReport: LyricFollowingReport | unknown,
  rawThresholds: LyricFollowingThresholds | unknown
): { ok: boolean; failures: string[] } {
  const parsedReport = lyricFollowingReportSchema.safeParse(rawReport)
  if (!parsedReport.success) {
    return { ok: false, failures: [`Invalid report: ${parsedReport.error.message}`] }
  }
  const report = parsedReport.data
  const parsed = thresholdsSchema.safeParse(rawThresholds)
  if (!parsed.success)
    return { ok: false, failures: [`Invalid thresholds: ${parsed.error.message}`] }
  const thresholds = parsed.data
  const failures: string[] = []
  const latencyMode = report.aggregate.observations.processingLatency.mode
  const requiredMetrics: Record<string, number | null> = {
    lineAccuracy: report.aggregate.lineAccuracy,
    trackingCoverage: report.aggregate.trackingCoverage,
    abstentionPrecision: report.aggregate.abstentionPrecision,
    abstentionRecall: report.aggregate.abstentionRecall,
    transitionSuccessRate: report.aggregate.transitionSuccessRate,
    recoverySuccessRate: report.aggregate.recoverySuccessRate,
    calibrationCoverage: report.aggregate.calibrationCoverage,
    brierScore: report.aggregate.brierScore,
    expectedCalibrationError: report.aggregate.expectedCalibrationError
  }
  if (latencyMode === 'runtime') {
    requiredMetrics.processingLatencyP95Ms = report.aggregate.observations.processingLatency.p95Ms
  }
  const nullRequiredMetrics = Object.entries(requiredMetrics)
    .filter(([, value]) => value === null)
    .map(([metric]) => `${metric}: required metric is null`)
  if (nullRequiredMetrics.length > 0) {
    return { ok: false, failures: nullRequiredMetrics }
  }
  if (report.version !== thresholds.reportVersion) failures.push('reportVersion mismatch')
  if (report.semanticsId !== thresholds.semanticsId) failures.push('semanticsId mismatch')
  if (report.configuration.trackerId !== thresholds.trackerId) failures.push('trackerId mismatch')
  if (report.evidenceDesignation !== thresholds.evidenceDesignation) {
    failures.push('evidenceDesignation mismatch')
  }
  if (report.aggregate.version !== thresholds.metricsVersion)
    failures.push('metricsVersion mismatch')
  if (report.metrics.some((metric) => metric.version !== thresholds.metricsVersion)) {
    failures.push('case metricsVersion mismatch')
  }

  const actualIdentities = report.metrics.map((metric) => ({
    caseId: metric.caseId,
    scenarioClass: metric.scenarioClass
  }))
  const expectedIdentities = thresholds.expectedCaseIdentities
  if (
    actualIdentities.length !== expectedIdentities.length ||
    actualIdentities.some(
      (identity, index) =>
        identity.caseId !== expectedIdentities[index]!.caseId ||
        identity.scenarioClass !== expectedIdentities[index]!.scenarioClass
    )
  ) {
    failures.push(
      'expectedCaseIdentities mismatch: report caseId/scenarioClass labels must exactly match the threshold fixture binding'
    )
  }

  const requireRuntimeLatency = latencyMode === 'runtime'
  checkMinimums('aggregate', report.aggregate, thresholds.minimums, failures, requireRuntimeLatency)
  for (const scenarioClass of Object.keys(
    thresholds.perScenarioMinimums
  ) as LyricFollowingScenarioClass[]) {
    checkMinimums(
      scenarioClass,
      report.perScenarioClass[scenarioClass],
      thresholds.perScenarioMinimums[scenarioClass]!,
      failures,
      requireRuntimeLatency
    )
  }

  const checks: [keyof typeof thresholds.gates, number | null, 'min' | 'max'][] = [
    ['minLineAccuracy', report.aggregate.lineAccuracy, 'min'],
    ['minTrackingCoverage', report.aggregate.trackingCoverage, 'min'],
    ['minAbstentionPrecision', report.aggregate.abstentionPrecision, 'min'],
    ['minAbstentionRecall', report.aggregate.abstentionRecall, 'min'],
    ['minTransitionSuccessRate', report.aggregate.transitionSuccessRate, 'min'],
    ['minRecoverySuccessRate', report.aggregate.recoverySuccessRate, 'min'],
    ['minCalibrationCoverage', report.aggregate.calibrationCoverage, 'min'],
    ['maxBrierScore', report.aggregate.brierScore, 'max'],
    ['maxExpectedCalibrationError', report.aggregate.expectedCalibrationError, 'max'],
    ['maxFalseAdvanceCount', report.aggregate.falseAdvanceCount, 'max'],
    ['maxFalseMatchCount', report.aggregate.falseMatchCount, 'max']
  ]
  if (requireRuntimeLatency) {
    checks.push([
      'maxProcessingLatencyP95Ms',
      report.aggregate.observations.processingLatency.p95Ms,
      'max'
    ])
  }
  for (const [key, actual, direction] of checks) {
    const expected = thresholds.gates[key]
    if (actual === null) failures.push(`${key}: metric is null`)
    else if (direction === 'min' ? actual < expected : actual > expected) {
      failures.push(`${key}: ${actual} ${direction === 'min' ? '<' : '>'} ${expected}`)
    }
  }
  return { ok: failures.length === 0, failures }
}
