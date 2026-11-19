import { z } from 'zod'
import { aggregateMetrics, deriveMetricValues, scoreCase } from './intervalMetrics'
import { groundTruthIntervalSchema } from './types'
import type {
  LyricFollowingMetricValues,
  LyricFollowingMetrics,
  LyricFollowingReport
} from './types'
import {
  LYRIC_FOLLOWING_METRICS_VERSION,
  LYRIC_FOLLOWING_REPORT_VERSION,
  LYRIC_FOLLOWING_SCENARIO_CLASSES,
  LYRIC_FOLLOWING_SEMANTICS_ID
} from './types'
import { assertValidGroundTruthIntervals } from './validateFixture'

const MINIMUM_METRICS: (keyof LyricFollowingMetricValues)[] = [
  'sectionAccuracy',
  'slideAccuracy',
  'lineAccuracy',
  'trackingCoverage',
  'abstentionPrecision',
  'abstentionRecall',
  'transitionSuccessRate',
  'recoverySuccessRate',
  'calibrationCoverage'
]
const MAXIMUM_METRICS: (keyof LyricFollowingMetricValues)[] = [
  'falseAdvanceCount',
  'falseMatchCount',
  'transitionLatencyMeanMs',
  'recoveryLatencyMeanMs',
  'brierScore',
  'expectedCalibrationError'
]

export function buildWorstCases(
  metrics: LyricFollowingMetrics[]
): LyricFollowingReport['worstCases'] {
  const result: LyricFollowingReport['worstCases'] = {}
  for (const key of [...MINIMUM_METRICS, ...MAXIMUM_METRICS]) {
    const candidates = metrics
      .filter((metric) => metric[key] !== null)
      .sort((a, b) => {
        const av = a[key] as number
        const bv = b[key] as number
        const direction = MINIMUM_METRICS.includes(key) ? av - bv : bv - av
        return direction || a.caseId.localeCompare(b.caseId)
      })
    if (candidates[0]) result[key] = candidates[0].caseId
  }
  for (const [key, select] of [
    [
      'processingLatencyMeanMs',
      (metric: LyricFollowingMetrics) => metric.observations.processingLatency.meanMs
    ],
    [
      'processingLatencyP95Ms',
      (metric: LyricFollowingMetrics) => metric.observations.processingLatency.p95Ms
    ]
  ] as const) {
    const candidate = [...metrics]
      .filter((metric) => select(metric) !== null)
      .sort(
        (a, b) => (select(b) as number) - (select(a) as number) || a.caseId.localeCompare(b.caseId)
      )[0]
    if (candidate) result[key] = candidate.caseId
  }
  return result
}

const ratio = z.number().finite().min(0).max(1)
const nullableRatio = ratio.nullable()
const nonnegative = z.number().finite().nonnegative()
const metricValuesShape = {
  sectionAccuracy: nullableRatio,
  slideAccuracy: nullableRatio,
  lineAccuracy: nullableRatio,
  trackingCoverage: nullableRatio,
  abstentionPrecision: nullableRatio,
  abstentionRecall: nullableRatio,
  transitionSuccessRate: nullableRatio,
  recoverySuccessRate: nullableRatio,
  transitionLatencyMeanMs: nonnegative.nullable(),
  recoveryLatencyMeanMs: nonnegative.nullable(),
  brierScore: nullableRatio,
  expectedCalibrationError: nullableRatio,
  calibrationCoverage: nullableRatio,
  falseAdvanceCount: z.number().int().nonnegative(),
  falseMatchCount: z.number().int().nonnegative()
}
const weightsSchema = z
  .object({
    labelledDurationMs: nonnegative,
    trackingDurationMs: nonnegative,
    validTrackingDurationMs: nonnegative,
    sectionCorrectDurationMs: nonnegative,
    slideCorrectDurationMs: nonnegative,
    lineCorrectDurationMs: nonnegative,
    trackingUncoveredDurationMs: nonnegative,
    abstentionEligibleDurationMs: nonnegative,
    abstentionTpMs: nonnegative,
    abstentionFpMs: nonnegative,
    abstentionFnMs: nonnegative,
    abstentionUncoveredDurationMs: nonnegative,
    excludedReacquiringDurationMs: nonnegative,
    calibrationEligibleDurationMs: nonnegative,
    calibrationWeightMs: nonnegative,
    calibrationUncoveredDurationMs: nonnegative,
    calibrationSquaredErrorWeight: nonnegative,
    transitionAttempts: z.number().int().nonnegative(),
    transitionSuccesses: z.number().int().nonnegative(),
    transitionSuccessLatencyTotalMs: nonnegative,
    recoveryAttempts: z.number().int().nonnegative(),
    recoverySuccesses: z.number().int().nonnegative(),
    recoverySuccessLatencyTotalMs: nonnegative
  })
  .strict()
const binSchema = z
  .object({
    lower: ratio,
    upper: ratio,
    upperInclusive: z.boolean(),
    weightMs: nonnegative,
    correctWeightMs: nonnegative,
    confidenceWeightMs: nonnegative,
    accuracy: nullableRatio,
    meanConfidence: nullableRatio
  })
  .strict()
const attemptSchema = z
  .object({
    intervalIndex: z.number().int().nonnegative(),
    startMs: nonnegative,
    censorMs: nonnegative,
    outcome: z.enum(['success', 'right_censored']),
    latencyMs: nonnegative.nullable()
  })
  .strict()
const processingLatencyObservationSchema = z
  .object({
    mode: z.enum(['runtime', 'disabled']),
    nondeterministic: z.boolean(),
    samplesMs: z.array(nonnegative),
    sampleCount: z.number().int().nonnegative(),
    totalMs: nonnegative,
    meanMs: nonnegative.nullable(),
    p50Ms: nonnegative.nullable(),
    p95Ms: nonnegative.nullable()
  })
  .strict()
  .superRefine((observation, context) => {
    const total = observation.samplesMs.reduce((sum, sample) => sum + sample, 0)
    const disabled = observation.mode === 'disabled'
    if (observation.nondeterministic !== !disabled) {
      context.addIssue({ code: 'custom', message: 'nondeterministic must reflect mode' })
    }
    if (observation.sampleCount !== observation.samplesMs.length) {
      context.addIssue({ code: 'custom', path: ['sampleCount'], message: 'must match samplesMs' })
    }
    if (observation.totalMs !== total) {
      context.addIssue({ code: 'custom', path: ['totalMs'], message: 'must equal sample total' })
    }
    if (
      disabled &&
      (observation.samplesMs.length > 0 ||
        observation.meanMs !== null ||
        observation.p50Ms !== null ||
        observation.p95Ms !== null)
    ) {
      context.addIssue({ code: 'custom', message: 'disabled observations must be empty and null' })
    }
    if (!disabled) {
      const sorted = [...observation.samplesMs].sort((a, b) => a - b)
      const percentile = (p: number): number | null =>
        sorted.length === 0
          ? null
          : (sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? null)
      const mean = sorted.length === 0 ? null : total / sorted.length
      if (
        observation.meanMs !== mean ||
        observation.p50Ms !== percentile(0.5) ||
        observation.p95Ms !== percentile(0.95)
      ) {
        context.addIssue({ code: 'custom', message: 'latency summaries must match raw samples' })
      }
    }
  })
const observationsSchema = z
  .object({ processingLatency: processingLatencyObservationSchema })
  .strict()
const predictionSchema = z
  .object({
    tMs: nonnegative,
    state: z.enum(['TRACKING', 'AD_LIB', 'INSTRUMENTAL', 'UNCERTAIN', 'REACQUIRING']),
    occurrenceId: z.string().nullable(),
    slideId: z.string().nullable(),
    lineId: z.string().nullable(),
    confidence: ratio,
    processingLatencyMs: nonnegative.nullable()
  })
  .strict()
const scoringEvidenceSchema = z
  .object({
    caseId: z.string().min(1),
    scenarioClass: z.enum(LYRIC_FOLLOWING_SCENARIO_CLASSES),
    predictions: z.array(predictionSchema),
    groundTruth: z.array(groundTruthIntervalSchema).min(1)
  })
  .strict()
  .superRefine((evidence, context) => {
    for (let index = 1; index < evidence.predictions.length; index += 1) {
      if (evidence.predictions[index]!.tMs < evidence.predictions[index - 1]!.tMs) {
        context.addIssue({
          code: 'custom',
          path: ['predictions', index, 'tMs'],
          message: 'predictions must be time ordered'
        })
      }
    }
    try {
      assertValidGroundTruthIntervals(evidence.caseId, evidence.groundTruth)
    } catch (error) {
      context.addIssue({
        code: 'custom',
        path: ['groundTruth'],
        message: error instanceof Error ? error.message : String(error)
      })
    }
  })
const aggregateSchema = z
  .object({
    version: z.literal(LYRIC_FOLLOWING_METRICS_VERSION),
    semanticsId: z.literal(LYRIC_FOLLOWING_SEMANTICS_ID),
    caseCount: z.number().int().nonnegative(),
    weights: weightsSchema,
    calibrationBins: z.array(binSchema).length(10),
    observations: observationsSchema,
    ...metricValuesShape
  })
  .strict()
const metricsSchema = z
  .object({
    version: z.literal(LYRIC_FOLLOWING_METRICS_VERSION),
    semanticsId: z.literal(LYRIC_FOLLOWING_SEMANTICS_ID),
    caseId: z.string().min(1),
    scenarioClass: z.enum(LYRIC_FOLLOWING_SCENARIO_CLASSES),
    scoringEvidence: scoringEvidenceSchema,
    weights: weightsSchema,
    transitionRecords: z.array(attemptSchema),
    recoveryRecords: z.array(attemptSchema),
    calibrationBins: z.array(binSchema).length(10),
    observations: observationsSchema,
    ...metricValuesShape
  })
  .strict()
const provenanceSchema = z
  .object({
    source: z.enum(['synthetic', 'redacted', 'licensed']),
    description: z.string().min(1),
    createdAt: z.string().min(1),
    licence: z.string().optional()
  })
  .strict()

function addSemanticIssue(
  context: z.RefinementCtx,
  path: (string | number)[],
  message: string
): void {
  context.addIssue({ code: 'custom', path, message })
}

function validateAttemptRecords(
  context: z.RefinementCtx,
  path: (string | number)[],
  records: LyricFollowingMetrics['transitionRecords']
): { attempts: number; successes: number; latencyTotalMs: number } {
  let successes = 0
  let latencyTotalMs = 0
  let previousIndex = -1
  const seen = new Set<number>()
  for (const [recordIndex, record] of records.entries()) {
    if (record.intervalIndex <= previousIndex || seen.has(record.intervalIndex)) {
      addSemanticIssue(
        context,
        [...path, recordIndex],
        'attempt interval indexes must be unique and sorted'
      )
    }
    previousIndex = record.intervalIndex
    seen.add(record.intervalIndex)
    if (record.censorMs < record.startMs) {
      addSemanticIssue(context, [...path, recordIndex, 'censorMs'], 'censor must not precede start')
    }
    if (record.outcome === 'success') {
      successes += 1
      if (record.latencyMs === null || record.latencyMs > record.censorMs - record.startMs) {
        addSemanticIssue(
          context,
          [...path, recordIndex, 'latencyMs'],
          'successful attempt requires in-window latency'
        )
      } else {
        latencyTotalMs += record.latencyMs
      }
    } else if (record.latencyMs !== null) {
      addSemanticIssue(
        context,
        [...path, recordIndex, 'latencyMs'],
        'right-censored attempt latency must be null'
      )
    }
  }
  return { attempts: records.length, successes, latencyTotalMs }
}

function validateCaseSemantics(
  context: z.RefinementCtx,
  metric: LyricFollowingMetrics,
  index: number
): void {
  const path = ['metrics', index] as (string | number)[]
  if (
    metric.caseId !== metric.scoringEvidence.caseId ||
    metric.scenarioClass !== metric.scoringEvidence.scenarioClass
  ) {
    addSemanticIssue(
      context,
      [...path, 'scoringEvidence'],
      'caseId and scenarioClass must exactly match outer metric identity'
    )
    return
  }
  let independentlyScored: LyricFollowingMetrics
  try {
    independentlyScored = scoreCase(
      metric.caseId,
      metric.scenarioClass,
      metric.scoringEvidence.predictions,
      metric.scoringEvidence.groundTruth,
      { processingLatencyMode: metric.observations.processingLatency.mode }
    )
  } catch (error) {
    addSemanticIssue(
      context,
      [...path, 'scoringEvidence'],
      `cannot be scored: ${error instanceof Error ? error.message : String(error)}`
    )
    return
  }
  if (stableStringify(metric) !== stableStringify(independentlyScored)) {
    addSemanticIssue(
      context,
      path,
      'weights, values, attempts, errors, bins, and observations must equal independent rescoring'
    )
  }
  const expectedValues = deriveMetricValues(
    metric.weights,
    metric.calibrationBins,
    metric.falseAdvanceCount,
    metric.falseMatchCount
  )
  for (const key of Object.keys(expectedValues) as (keyof LyricFollowingMetricValues)[]) {
    if (metric[key] !== expectedValues[key]) {
      addSemanticIssue(context, [...path, key], `must equal recomputed ${String(key)}`)
    }
  }

  const transition = validateAttemptRecords(
    context,
    [...path, 'transitionRecords'],
    metric.transitionRecords
  )
  const recovery = validateAttemptRecords(
    context,
    [...path, 'recoveryRecords'],
    metric.recoveryRecords
  )
  const expectedAttemptWeights = {
    transitionAttempts: transition.attempts,
    transitionSuccesses: transition.successes,
    transitionSuccessLatencyTotalMs: transition.latencyTotalMs,
    recoveryAttempts: recovery.attempts,
    recoverySuccesses: recovery.successes,
    recoverySuccessLatencyTotalMs: recovery.latencyTotalMs
  }
  for (const [key, expected] of Object.entries(expectedAttemptWeights)) {
    if (metric.weights[key as keyof typeof expectedAttemptWeights] !== expected) {
      addSemanticIssue(context, [...path, 'weights', key], `must equal recomputed ${key}`)
    }
  }
}

function validateReportSemantics(context: z.RefinementCtx, report: LyricFollowingReport): void {
  const caseIds = report.metrics.map((metric) => metric.caseId)
  const sortedIds = [...caseIds].sort((a, b) => a.localeCompare(b))
  if (
    new Set(caseIds).size !== caseIds.length ||
    caseIds.some((id, index) => id !== sortedIds[index])
  ) {
    addSemanticIssue(context, ['metrics'], 'case IDs must be unique and lexically sorted')
  }
  report.metrics.forEach((metric, index) => validateCaseSemantics(context, metric, index))

  const expectedAggregate = aggregateMetrics(report.metrics)
  if (stableStringify(report.aggregate) !== stableStringify(expectedAggregate)) {
    addSemanticIssue(context, ['aggregate'], 'must equal aggregate recomputed from case metrics')
  }

  const grouped = new Map<string, LyricFollowingMetrics[]>()
  for (const metric of report.metrics) {
    const members = grouped.get(metric.scenarioClass)
    if (members) members.push(metric)
    else grouped.set(metric.scenarioClass, [metric])
  }
  const expectedClasses = Object.fromEntries(
    [...grouped.entries()].map(([scenarioClass, members]) => [
      scenarioClass,
      aggregateMetrics(members)
    ])
  )
  if (stableStringify(report.perScenarioClass) !== stableStringify(expectedClasses)) {
    addSemanticIssue(
      context,
      ['perScenarioClass'],
      'must match case class membership and recomputed class aggregates'
    )
  }

  const expectedWorstCases = buildWorstCases(report.metrics)
  if (stableStringify(report.worstCases) !== stableStringify(expectedWorstCases)) {
    addSemanticIssue(
      context,
      ['worstCases'],
      'keys, IDs, directions, and lexical tie-breaks must match recomputed worst cases'
    )
  }
}

export const lyricFollowingReportSchema = z
  .object({
    version: z.literal(LYRIC_FOLLOWING_REPORT_VERSION),
    semanticsId: z.literal(LYRIC_FOLLOWING_SEMANTICS_ID),
    generatedAt: z.string().min(1),
    evidenceDesignation: z.enum(['synthetic-regression', 'field-evaluation']),
    configuration: z
      .object({
        trackerId: z.string().min(1),
        fixturePath: z.string(),
        platform: z.string().min(1)
      })
      .strict(),
    provenance: provenanceSchema,
    metrics: z.array(metricsSchema),
    aggregate: aggregateSchema,
    perScenarioClass: z.partialRecord(z.enum(LYRIC_FOLLOWING_SCENARIO_CLASSES), aggregateSchema),
    worstCases: z.record(z.string(), z.string())
  })
  .strict()
  .superRefine((report, context) => {
    const expected =
      report.provenance.source === 'synthetic' ? 'synthetic-regression' : 'field-evaluation'
    if (report.evidenceDesignation !== expected) {
      context.addIssue({
        code: 'custom',
        path: ['evidenceDesignation'],
        message: `must be ${expected} for ${report.provenance.source} provenance`
      })
    }
    const populations: readonly (readonly [
      string,
      { calibrationBins: z.infer<typeof binSchema>[]; weights: z.infer<typeof weightsSchema> }
    ])[] = [
      ['aggregate', report.aggregate],
      ...report.metrics.map((metric, index) => [`metrics.${index}`, metric] as const),
      ...Object.entries(report.perScenarioClass).map(
        ([scenarioClass, aggregate]) => [`perScenarioClass.${scenarioClass}`, aggregate] as const
      )
    ]
    for (const [path, population] of populations) {
      population.calibrationBins.forEach((bin, index) => {
        if (
          bin.lower !== index / 10 ||
          bin.upper !== (index + 1) / 10 ||
          bin.upperInclusive !== (index === 9) ||
          bin.correctWeightMs > bin.weightMs ||
          bin.confidenceWeightMs > bin.weightMs ||
          bin.accuracy !== (bin.weightMs === 0 ? null : bin.correctWeightMs / bin.weightMs) ||
          bin.meanConfidence !== (bin.weightMs === 0 ? null : bin.confidenceWeightMs / bin.weightMs)
        ) {
          context.addIssue({
            code: 'custom',
            path: [path, 'calibrationBins', index],
            message: 'invalid fixed ECE bin bounds or weights'
          })
        }
      })
      if (
        population.calibrationBins.reduce((sum, bin) => sum + bin.weightMs, 0) !==
        population.weights.calibrationWeightMs
      ) {
        context.addIssue({
          code: 'custom',
          path: [path, 'calibrationBins'],
          message: 'ECE bin weights must equal calibrationWeightMs'
        })
      }
    }
    validateReportSemantics(context, report as LyricFollowingReport)
  })

export function parseLyricFollowingReport(raw: unknown): LyricFollowingReport {
  return lyricFollowingReportSchema.parse(raw) as LyricFollowingReport
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = sortKeys((value as Record<string, unknown>)[key])
        return result
      }, {})
  }
  return value
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2)
}

export function deterministicReportProjection(report: LyricFollowingReport): unknown {
  const omitted = Symbol('nondeterministic-observation')
  const stripRuntimeObservations = (value: unknown): unknown | typeof omitted => {
    if (
      value &&
      typeof value === 'object' &&
      (value as { mode?: unknown }).mode === 'runtime' &&
      (value as { nondeterministic?: unknown }).nondeterministic === true
    ) {
      return omitted
    }
    if (Array.isArray(value)) return value.map(stripRuntimeObservations)
    if (value && typeof value === 'object') {
      const entries: [string, unknown][] = []
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        const projected = stripRuntimeObservations(child)
        if (projected !== omitted) entries.push([key, projected])
      }
      return Object.fromEntries(entries)
    }
    return value
  }
  const hasRuntimeObservations = report.metrics.some(
    (metric) => metric.observations.processingLatency.mode === 'runtime'
  )
  const worstCases = hasRuntimeObservations
    ? Object.fromEntries(
        Object.entries(report.worstCases).filter(([key]) => !key.startsWith('processingLatency'))
      )
    : report.worstCases
  const metrics = report.metrics.map((metric) =>
    metric.observations.processingLatency.mode === 'runtime'
      ? {
          ...metric,
          scoringEvidence: {
            ...metric.scoringEvidence,
            predictions: metric.scoringEvidence.predictions.map((prediction) => ({
              ...prediction,
              processingLatencyMs: null
            }))
          }
        }
      : metric
  )
  return stripRuntimeObservations({
    ...report,
    metrics,
    configuration: { ...report.configuration, fixturePath: '<fixture-path>' },
    worstCases
  })
}

function formatRatio(value: number | null): string {
  return value === null ? 'N/A' : `${(value * 100).toFixed(1)}%`
}

function formatMs(value: number | null): string {
  return value === null ? 'N/A' : `${value.toFixed(3)} ms`
}

export function formatMarkdownReport(report: LyricFollowingReport): string {
  const aggregate = report.aggregate
  const lines = [
    '# Lyric-following benchmark report',
    '',
    `Generated: ${report.generatedAt}`,
    `Fixture: ${report.configuration.fixturePath}`,
    `Tracker: ${report.configuration.trackerId}`,
    `Evidence: ${report.evidenceDesignation}`,
    `Semantics: ${report.semanticsId}`,
    '',
    '## Aggregate',
    '',
    `- Cases: ${aggregate.caseCount}`,
    `- Labelled duration: ${aggregate.weights.labelledDurationMs} ms`,
    `- Line accuracy: ${formatRatio(aggregate.lineAccuracy)}`,
    `- Tracking coverage: ${formatRatio(aggregate.trackingCoverage)}`,
    `- Abstention precision: ${formatRatio(aggregate.abstentionPrecision)}`,
    `- Abstention recall: ${formatRatio(aggregate.abstentionRecall)}`,
    `- Transition success: ${formatRatio(aggregate.transitionSuccessRate)}`,
    `- Recovery success: ${formatRatio(aggregate.recoverySuccessRate)}`,
    `- Recovery latency: ${formatMs(aggregate.recoveryLatencyMeanMs)}`,
    `- Processing latency p95 (nondeterministic observation): ${formatMs(aggregate.observations.processingLatency.p95Ms)}`,
    `- Brier score: ${aggregate.brierScore?.toFixed(4) ?? 'N/A'}`,
    `- ECE: ${aggregate.expectedCalibrationError?.toFixed(4) ?? 'N/A'}`,
    `- Calibration coverage: ${formatRatio(aggregate.calibrationCoverage)}`,
    '',
    '## Per-case',
    ''
  ]
  for (const metric of report.metrics) {
    lines.push(`### ${metric.caseId} (${metric.scenarioClass})`)
    lines.push('')
    lines.push(`- Line accuracy: ${formatRatio(metric.lineAccuracy)}`)
    lines.push(`- Tracking coverage: ${formatRatio(metric.trackingCoverage)}`)
    lines.push(
      `- Abstention precision/recall: ${formatRatio(metric.abstentionPrecision)} / ${formatRatio(metric.abstentionRecall)}`
    )
    lines.push(`- Recovery success: ${formatRatio(metric.recoverySuccessRate)}`)
    lines.push('')
  }
  lines.push(
    '## Provenance',
    '',
    `- Source: ${report.provenance.source}`,
    `- ${report.provenance.description}`,
    ''
  )
  return lines.join('\n')
}

export function buildReportPayload(
  partial: Omit<LyricFollowingReport, 'version'>
): LyricFollowingReport {
  return parseLyricFollowingReport({ version: LYRIC_FOLLOWING_REPORT_VERSION, ...partial })
}
