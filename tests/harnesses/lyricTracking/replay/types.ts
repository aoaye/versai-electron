import { z } from 'zod'
import type { StabilizedTranscriptSnapshot } from '../../../../src/shared/transcriptStabilization'
import type { LyricTrackingDocument } from '../../../../src/shared/lyricTracking/types'

export const LYRIC_FOLLOWING_FIXTURE_VERSION = 2 as const
export const LYRIC_FOLLOWING_METRICS_VERSION = 2 as const
export const LYRIC_FOLLOWING_REPORT_VERSION = 2 as const
export const LYRIC_FOLLOWING_SEMANTICS_ID = 'lyric-following-duration-v2' as const
export const LYRIC_FOLLOWING_THRESHOLD_VERSION = 2 as const

export const LYRIC_FOLLOWING_SCENARIO_CLASSES = [
  'clean_vocals',
  'asr_noise',
  'repeat',
  'skip',
  'ad_lib',
  'instrumental',
  'manual_jump',
  'wrong_song',
  'reacquisition',
  'normalization'
] as const
export type LyricFollowingScenarioClass = (typeof LYRIC_FOLLOWING_SCENARIO_CLASSES)[number]

export type LyricFollowingState =
  | 'TRACKING'
  | 'AD_LIB'
  | 'INSTRUMENTAL'
  | 'UNCERTAIN'
  | 'REACQUIRING'

export interface ReplayTranscriptEvent {
  tMs: number
  snapshot: StabilizedTranscriptSnapshot
}

export interface ReplayOperatorEvent {
  tMs: number
  type: 'manual_jump' | 'anchor' | 'silence_start' | 'silence_end'
  lineId?: string
  slideId?: string
  occurrenceId?: string
}

export interface GroundTruthPosition {
  occurrenceId?: string
  slideId?: string
  lineId?: string
}

export interface GroundTruthInterval {
  startMs: number
  endMs: number
  state: LyricFollowingState
  acceptable: GroundTruthPosition[]
}

export interface LyricFollowingFixtureCase {
  id: string
  description: string
  scenarioClass: LyricFollowingScenarioClass
  song: {
    id: string
    lyrics: string
    updatedAt?: string
  }
  transcriptEvents: ReplayTranscriptEvent[]
  operatorEvents?: ReplayOperatorEvent[]
  groundTruth: GroundTruthInterval[]
}

export interface LyricFollowingFixtureProvenance {
  source: 'synthetic' | 'redacted' | 'licensed'
  description: string
  createdAt: string
  licence?: string
}

export interface LyricFollowingFixtureBundle {
  version: typeof LYRIC_FOLLOWING_FIXTURE_VERSION
  provenance: LyricFollowingFixtureProvenance
  cases: LyricFollowingFixtureCase[]
}

export interface TrackerPrediction {
  tMs: number
  state: LyricFollowingState
  occurrenceId: string | null
  slideId: string | null
  lineId: string | null
  confidence: number
  processingLatencyMs: number | null
}

export interface LyricFollowingTracker {
  reset(document: LyricTrackingDocument): TrackerResetReceipt
  ingestTranscript(event: ReplayTranscriptEvent): TrackerPrediction
  ingestOperator(event: ReplayOperatorEvent): TrackerPrediction | null
}

export interface TrackerResetReceipt {
  accepted: boolean
  tMs: 0
  sourceRevision: string
  reason?: string
}

export type LyricFollowingTrackerFactory = () => LyricFollowingTracker

export interface CensoredAttempt {
  intervalIndex: number
  startMs: number
  censorMs: number
  outcome: 'success' | 'right_censored'
  latencyMs: number | null
}

export interface CalibrationBin {
  lower: number
  upper: number
  upperInclusive: boolean
  weightMs: number
  correctWeightMs: number
  confidenceWeightMs: number
  accuracy: number | null
  meanConfidence: number | null
}

export interface LyricFollowingMetricValues {
  sectionAccuracy: number | null
  slideAccuracy: number | null
  lineAccuracy: number | null
  trackingCoverage: number | null
  abstentionPrecision: number | null
  abstentionRecall: number | null
  transitionSuccessRate: number | null
  recoverySuccessRate: number | null
  transitionLatencyMeanMs: number | null
  recoveryLatencyMeanMs: number | null
  brierScore: number | null
  expectedCalibrationError: number | null
  calibrationCoverage: number | null
  falseAdvanceCount: number
  falseMatchCount: number
}

export interface LyricFollowingMetricWeights {
  labelledDurationMs: number
  trackingDurationMs: number
  validTrackingDurationMs: number
  sectionCorrectDurationMs: number
  slideCorrectDurationMs: number
  lineCorrectDurationMs: number
  trackingUncoveredDurationMs: number
  abstentionEligibleDurationMs: number
  abstentionTpMs: number
  abstentionFpMs: number
  abstentionFnMs: number
  abstentionUncoveredDurationMs: number
  excludedReacquiringDurationMs: number
  calibrationEligibleDurationMs: number
  calibrationWeightMs: number
  calibrationUncoveredDurationMs: number
  calibrationSquaredErrorWeight: number
  transitionAttempts: number
  transitionSuccesses: number
  transitionSuccessLatencyTotalMs: number
  recoveryAttempts: number
  recoverySuccesses: number
  recoverySuccessLatencyTotalMs: number
}

export interface ProcessingLatencyObservation {
  mode: 'runtime' | 'disabled'
  nondeterministic: boolean
  samplesMs: number[]
  sampleCount: number
  totalMs: number
  meanMs: number | null
  p50Ms: number | null
  p95Ms: number | null
}

export interface LyricFollowingMetrics extends LyricFollowingMetricValues {
  version: typeof LYRIC_FOLLOWING_METRICS_VERSION
  semanticsId: typeof LYRIC_FOLLOWING_SEMANTICS_ID
  caseId: string
  scenarioClass: LyricFollowingScenarioClass
  scoringEvidence: {
    caseId: string
    scenarioClass: LyricFollowingScenarioClass
    predictions: TrackerPrediction[]
    groundTruth: GroundTruthInterval[]
  }
  weights: LyricFollowingMetricWeights
  transitionRecords: CensoredAttempt[]
  recoveryRecords: CensoredAttempt[]
  calibrationBins: CalibrationBin[]
  observations: {
    processingLatency: ProcessingLatencyObservation
  }
}

export interface LyricFollowingAggregate extends LyricFollowingMetricValues {
  version: typeof LYRIC_FOLLOWING_METRICS_VERSION
  semanticsId: typeof LYRIC_FOLLOWING_SEMANTICS_ID
  caseCount: number
  weights: LyricFollowingMetricWeights
  calibrationBins: CalibrationBin[]
  observations: {
    processingLatency: ProcessingLatencyObservation
  }
}

export interface LyricFollowingReport {
  version: typeof LYRIC_FOLLOWING_REPORT_VERSION
  semanticsId: typeof LYRIC_FOLLOWING_SEMANTICS_ID
  generatedAt: string
  evidenceDesignation: 'synthetic-regression' | 'field-evaluation'
  configuration: {
    trackerId: string
    fixturePath: string
    platform: string
  }
  provenance: LyricFollowingFixtureProvenance
  metrics: LyricFollowingMetrics[]
  aggregate: LyricFollowingAggregate
  perScenarioClass: Partial<Record<LyricFollowingScenarioClass, LyricFollowingAggregate>>
  worstCases: Partial<
    Record<
      keyof LyricFollowingMetricValues | 'processingLatencyMeanMs' | 'processingLatencyP95Ms',
      string
    >
  >
}

const stabilizedSnapshotSchema = z
  .object({
    display: z
      .object({
        committedText: z.string(),
        provisionalTail: z.string()
      })
      .strict(),
    retrieval: z
      .object({
        committedText: z.string()
      })
      .strict(),
    revision: z
      .object({
        previousCommitted: z.string(),
        committedText: z.string()
      })
      .strict()
      .nullable(),
    policyId: z.enum(['local-agreement-2', 'alignatt'])
  })
  .strict()

export const replayTranscriptEventSchema = z
  .object({
    tMs: z.number().finite().nonnegative(),
    snapshot: stabilizedSnapshotSchema
  })
  .strict()

export const replayOperatorEventSchema = z
  .object({
    tMs: z.number().finite().nonnegative(),
    type: z.enum(['manual_jump', 'anchor', 'silence_start', 'silence_end']),
    lineId: z.string().optional(),
    slideId: z.string().optional(),
    occurrenceId: z.string().optional()
  })
  .strict()

export const groundTruthIntervalSchema = z
  .object({
    startMs: z.number().finite().nonnegative(),
    endMs: z.number().finite().nonnegative(),
    state: z.enum(['TRACKING', 'AD_LIB', 'INSTRUMENTAL', 'UNCERTAIN', 'REACQUIRING']),
    acceptable: z.array(
      z
        .object({
          occurrenceId: z.string().optional(),
          slideId: z.string().optional(),
          lineId: z.string().optional()
        })
        .strict()
    )
  })
  .strict()

export const lyricFollowingFixtureCaseSchema = z
  .object({
    id: z.string().min(1),
    description: z.string().min(1),
    scenarioClass: z.enum(LYRIC_FOLLOWING_SCENARIO_CLASSES),
    song: z
      .object({
        id: z.string().min(1),
        lyrics: z.string(),
        updatedAt: z.string().optional()
      })
      .strict(),
    transcriptEvents: z.array(replayTranscriptEventSchema).min(1),
    operatorEvents: z.array(replayOperatorEventSchema).optional(),
    groundTruth: z.array(groundTruthIntervalSchema).min(1)
  })
  .strict()

export const lyricFollowingFixtureBundleSchema = z
  .object({
    version: z.literal(LYRIC_FOLLOWING_FIXTURE_VERSION),
    provenance: z
      .object({
        source: z.enum(['synthetic', 'redacted', 'licensed']),
        description: z.string().min(1),
        createdAt: z.string().min(1),
        licence: z.string().optional()
      })
      .strict(),
    cases: z.array(lyricFollowingFixtureCaseSchema).min(1)
  })
  .strict()

export function snapshotFromCommitted(
  committedText: string,
  policyId: StabilizedTranscriptSnapshot['policyId'] = 'local-agreement-2'
): StabilizedTranscriptSnapshot {
  return {
    display: { committedText, provisionalTail: '' },
    retrieval: { committedText },
    revision: null,
    policyId
  }
}
