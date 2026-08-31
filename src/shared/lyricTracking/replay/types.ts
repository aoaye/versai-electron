import { z } from 'zod'
import type { StabilizedTranscriptSnapshot } from '../../transcriptStabilization'
import type { LyricTrackingDocument } from '../types'

export const LYRIC_FOLLOWING_FIXTURE_VERSION = 1 as const
export const LYRIC_FOLLOWING_REPORT_VERSION = 1 as const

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
  processingLatencyMs: number
}

export interface LyricFollowingTracker {
  reset(document: LyricTrackingDocument): void
  ingestTranscript(event: ReplayTranscriptEvent): TrackerPrediction
  ingestOperator(event: ReplayOperatorEvent): TrackerPrediction | null
}

export interface IntervalScore {
  caseId: string
  intervalIndex: number
  state: LyricFollowingState
  startMs: number
  endMs: number
  sectionCorrect: boolean
  slideCorrect: boolean
  lineCorrect: boolean
  abstained: boolean
}

export interface LyricFollowingMetrics {
  version: typeof LYRIC_FOLLOWING_REPORT_VERSION
  caseId: string
  sectionAccuracy: number
  slideAccuracy: number
  lineAccuracy: number
  trackingCoverage: number
  abstentionRate: number
  falseAdvanceCount: number
  falseMatchCount: number
  meanTransitionLatencyMs: number
  meanReacquisitionMs: number
  meanProcessingLatencyMs: number
  confidenceCalibration: number
  intervalScores: IntervalScore[]
}

export interface LyricFollowingReport {
  version: typeof LYRIC_FOLLOWING_REPORT_VERSION
  generatedAt: string
  configuration: {
    trackerId: string
    fixturePath: string
    platform: string
  }
  provenance: LyricFollowingFixtureProvenance
  metrics: LyricFollowingMetrics[]
  aggregate: Omit<LyricFollowingMetrics, 'caseId' | 'intervalScores'> & {
    matchLatencyP50Ms?: number
    matchLatencyP95Ms?: number
  }
}

const stabilizedSnapshotSchema = z.object({
  display: z.object({
    committedText: z.string(),
    provisionalTail: z.string()
  }),
  retrieval: z.object({
    committedText: z.string()
  }),
  revision: z
    .object({
      previousCommitted: z.string(),
      committedText: z.string()
    })
    .nullable(),
  policyId: z.enum(['local-agreement-2', 'alignatt'])
})

export const replayTranscriptEventSchema = z.object({
  tMs: z.number().finite().nonnegative(),
  snapshot: stabilizedSnapshotSchema
})

export const replayOperatorEventSchema = z.object({
  tMs: z.number().finite().nonnegative(),
  type: z.enum(['manual_jump', 'anchor', 'silence_start', 'silence_end']),
  lineId: z.string().optional(),
  slideId: z.string().optional(),
  occurrenceId: z.string().optional()
})

export const groundTruthIntervalSchema = z.object({
  startMs: z.number().finite().nonnegative(),
  endMs: z.number().finite().nonnegative(),
  state: z.enum(['TRACKING', 'AD_LIB', 'INSTRUMENTAL', 'UNCERTAIN', 'REACQUIRING']),
  acceptable: z.array(
    z.object({
      occurrenceId: z.string().optional(),
      slideId: z.string().optional(),
      lineId: z.string().optional()
    })
  )
})

export const lyricFollowingFixtureCaseSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  song: z.object({
    id: z.string().min(1),
    lyrics: z.string(),
    updatedAt: z.string().optional()
  }),
  transcriptEvents: z.array(replayTranscriptEventSchema).min(1),
  operatorEvents: z.array(replayOperatorEventSchema).optional(),
  groundTruth: z.array(groundTruthIntervalSchema).min(1)
})

export const lyricFollowingFixtureBundleSchema = z.object({
  version: z.literal(LYRIC_FOLLOWING_FIXTURE_VERSION),
  provenance: z.object({
    source: z.enum(['synthetic', 'redacted', 'licensed']),
    description: z.string().min(1),
    createdAt: z.string().min(1),
    licence: z.string().optional()
  }),
  cases: z.array(lyricFollowingFixtureCaseSchema).min(1)
})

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
