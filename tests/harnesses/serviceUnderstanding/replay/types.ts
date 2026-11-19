import { z } from 'zod'
import {
  INTERPRETED_SERVICE_EVENT_TYPES,
  agendaItemDisplayedPayloadSchema,
  operatorActionPayloadSchema,
  outputModeChangedPayloadSchema,
  serviceEndedPayloadSchema,
  serviceStartedPayloadSchema,
  slideDisplayedPayloadSchema,
  songBoundaryPayloadSchema,
  type ServiceEventPayload,
  type ServiceEventSource,
  type ServiceEventType
} from '../../../../src/shared/serviceEvents'

export const SERVICE_UNDERSTANDING_FIXTURE_VERSION = 1 as const
export const SERVICE_UNDERSTANDING_METRICS_VERSION = 1 as const
export const SERVICE_UNDERSTANDING_REPORT_VERSION = 1 as const
export const SERVICE_UNDERSTANDING_SEMANTICS_ID = 'service-understanding-phase-v1' as const

export const SERVICE_UNDERSTANDING_SCENARIO_CLASSES = [
  'phase_coverage',
  'short_transition',
  'uncertain',
  'corrections',
  'gaps',
  'ad_hoc',
  'plan_deviation',
  'interleave'
] as const
export type ServiceUnderstandingScenarioClass =
  (typeof SERVICE_UNDERSTANDING_SCENARIO_CLASSES)[number]

/** Closed phase set matching VRS-220 labels (labels only — no recognizer). */
export const SERVICE_PHASES = [
  'PRE_SERVICE',
  'WORSHIP',
  'PRAYER',
  'ANNOUNCEMENTS',
  'OFFERING',
  'SERMON',
  'COMMUNION',
  'MINISTRY',
  'OTHER',
  'UNCERTAIN'
] as const
export type ServicePhaseLabel = (typeof SERVICE_PHASES)[number]

export const NAMED_SERVICE_PHASES = SERVICE_PHASES.filter(
  (phase): phase is Exclude<ServicePhaseLabel, 'UNCERTAIN'> => phase !== 'UNCERTAIN'
)

export const FACTUAL_SERVICE_EVENT_TYPES = [
  'SERVICE_STARTED',
  'SERVICE_ENDED',
  'AGENDA_ITEM_DISPLAYED',
  'SLIDE_DISPLAYED',
  'SONG_STARTED',
  'SONG_ENDED',
  'OUTPUT_MODE_CHANGED',
  'OPERATOR_ACTION'
] as const satisfies readonly Exclude<
  ServiceEventType,
  (typeof INTERPRETED_SERVICE_EVENT_TYPES)[number]
>[]

export type FactualServiceEventType = (typeof FACTUAL_SERVICE_EVENT_TYPES)[number]

export type ServiceUnderstandingProvenanceSource =
  | 'synthetic'
  | 'redacted'
  | 'licensed'
  | 'local_consented'

export interface ServiceUnderstandingProvenance {
  source: ServiceUnderstandingProvenanceSource
  description: string
  createdAt: string
  language: string
  retentionExportPolicy: string
  licence?: string
  consent?: string
}

export interface ReplayServiceEvent {
  serviceUs: number
  id: string
  eventType: FactualServiceEventType
  dataLevel: 'FACTUAL'
  source: ServiceEventSource
  payload: ServiceEventPayload
}

export interface ReplayTranscriptSegment {
  id: string
  /** Aligns with VRS-218 `TranscriptSegment.startServiceUs`. */
  startServiceUs: number
  text: string
  endServiceUs?: number | null
  confidence?: number | null
  language?: string | null
  supersedesSegmentId?: string | null
}

export interface ReplayPlanItem {
  id: string
  type: 'song' | 'scripture' | 'presentation' | 'media' | 'other'
  title: string
}

export interface ReplayPlanSnapshot {
  planId: string | null
  items: ReplayPlanItem[]
}

export interface OperatorPhaseAnchor {
  id: string
  serviceUs: number
  phase: ServicePhaseLabel
}

export interface GroundTruthPhaseInterval {
  startServiceUs: number
  endServiceUs: number
  phase: ServicePhaseLabel
}

export interface GroundTruthTopicInterval {
  startServiceUs: number
  endServiceUs: number
  topicId: string
  label: string
}

/** Expected extractable fact with labelled evidence segment IDs (VRS-224 scorers). */
export interface GroundTruthFactEvidence {
  id: string
  startServiceUs: number
  endServiceUs?: number | null
  claimText: string
  evidenceSegmentIds: string[]
}

/** Expected note citation spans for note-evidence scoring (VRS-225). */
export interface GroundTruthNoteCitation {
  noteId: string
  claimText: string
  citedEvidenceIds: string[]
  unsupported?: boolean
}

/** Optional future predicted facts emitted by a recognizer (Slice B scores stream heuristic). */
export interface PredictedFactEvidence {
  id: string
  evidenceSegmentIds: string[]
}

export interface PredictedNoteCitation {
  noteId: string
  citedEvidenceIds: string[]
  unsupported?: boolean
}

export interface ServiceUnderstandingFixtureCase {
  id: string
  description: string
  scenarioClass: ServiceUnderstandingScenarioClass
  factualEvents: ReplayServiceEvent[]
  transcriptSegments: ReplayTranscriptSegment[]
  corrections?: ReplayTranscriptSegment[]
  planSnapshot?: ReplayPlanSnapshot | null
  operatorPhaseAnchors?: OperatorPhaseAnchor[]
  groundTruthPhases: GroundTruthPhaseInterval[]
  groundTruthTopics?: GroundTruthTopicInterval[]
  groundTruthFacts?: GroundTruthFactEvidence[]
  groundTruthNotes?: GroundTruthNoteCitation[]
}

export interface ServiceUnderstandingFixtureBundle {
  version: typeof SERVICE_UNDERSTANDING_FIXTURE_VERSION
  provenance: ServiceUnderstandingProvenance
  cases: ServiceUnderstandingFixtureCase[]
}

export interface ServiceUnderstandingResetContext {
  caseId: string
  planSnapshot: ReplayPlanSnapshot | null
  analysisConfigVersion?: string
}

export interface RecognizerResetReceipt {
  accepted: boolean
  serviceUs: 0
  caseId: string
  reason?: string
}

export interface ServiceUnderstandingPrediction {
  serviceUs: number
  phase: ServicePhaseLabel
  confidence: number
  evidenceIds: string[]
  topicId: string | null
  processingLatencyMs: number | null
  /** Optional — VRS-224 predictors may emit these; Slice B baseline scores via stream heuristic. */
  predictedFacts?: PredictedFactEvidence[]
  predictedNotes?: PredictedNoteCitation[]
}

export interface ServiceUnderstandingRecognizer {
  reset(context: ServiceUnderstandingResetContext): RecognizerResetReceipt
  ingestOperatorAnchor(anchor: OperatorPhaseAnchor): ServiceUnderstandingPrediction[]
  ingestPlanCue(plan: ReplayPlanSnapshot, serviceUs: number): ServiceUnderstandingPrediction[]
  ingestFactualEvent(event: ReplayServiceEvent): ServiceUnderstandingPrediction[]
  ingestTranscriptSegment(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[]
  ingestCorrection(segment: ReplayTranscriptSegment): ServiceUnderstandingPrediction[]
}

export type ServiceUnderstandingRecognizerFactory = () => ServiceUnderstandingRecognizer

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

export interface PhaseMetricValues {
  microF1: number | null
  macroF1: number | null
  boundaryErrorMeanUs: number | null
  boundaryErrorCount: number
  churnPerUs: number | null
  meanDwellUs: number | null
  abstentionPrecision: number | null
  abstentionRecall: number | null
  labelledDurationUs: number
  uncoveredDurationUs: number
}

export interface PhaseMetricWeights {
  labelledDurationUs: number
  uncoveredDurationUs: number
  classifiedDurationUs: number
  correctDurationUs: number
  abstentionTpUs: number
  abstentionFpUs: number
  abstentionFnUs: number
  boundaryErrorTotalUs: number
  boundaryErrorCount: number
  predictionChangeCount: number
  dwellTotalUs: number
  dwellSegmentCount: number
  perPhaseTpUs: Record<string, number>
  perPhaseFpUs: Record<string, number>
  perPhaseFnUs: Record<string, number>
}

export interface TopicMetricValues {
  boundaryF1: number | null
  labelAccuracy: number | null
}

export interface ExtractionMetricValues {
  precision: number | null
  recall: number | null
}

export interface NoteEvidenceMetricValues {
  citationCoverage: number | null
  unsupportedClaimRate: number | null
}

/**
 * Resource observations. Deterministic (`disabled`) mode always returns nulls.
 * Runtime sampling is nondeterministic (like lyric processing latency).
 */
export interface ResourceMetricValues {
  peakRssMb: number | null
  cpuTimeMs: number | null
  mode: 'runtime' | 'disabled'
  nondeterministic: boolean
}

export interface ServiceUnderstandingCaseMetrics extends PhaseMetricValues {
  version: typeof SERVICE_UNDERSTANDING_METRICS_VERSION
  semanticsId: typeof SERVICE_UNDERSTANDING_SEMANTICS_ID
  caseId: string
  scenarioClass: ServiceUnderstandingScenarioClass
  weights: PhaseMetricWeights
  topic: TopicMetricValues
  extraction: ExtractionMetricValues
  noteEvidence: NoteEvidenceMetricValues
  resources: ResourceMetricValues
  observations: {
    processingLatency: ProcessingLatencyObservation
  }
}

export interface ServiceUnderstandingAggregate extends PhaseMetricValues {
  version: typeof SERVICE_UNDERSTANDING_METRICS_VERSION
  semanticsId: typeof SERVICE_UNDERSTANDING_SEMANTICS_ID
  caseCount: number
  weights: PhaseMetricWeights
  topic: TopicMetricValues
  extraction: ExtractionMetricValues
  noteEvidence: NoteEvidenceMetricValues
  resources: ResourceMetricValues
  observations: {
    processingLatency: ProcessingLatencyObservation
  }
}

export interface ServiceUnderstandingReport {
  version: typeof SERVICE_UNDERSTANDING_REPORT_VERSION
  semanticsId: typeof SERVICE_UNDERSTANDING_SEMANTICS_ID
  generatedAt: string
  evidenceDesignation: 'synthetic-regression' | 'field-evaluation'
  configuration: {
    recognizerId: string
    fixturePath: string
    platform: string
  }
  provenance: ServiceUnderstandingProvenance
  metrics: ServiceUnderstandingCaseMetrics[]
  aggregate: ServiceUnderstandingAggregate
  perScenarioClass: Partial<
    Record<ServiceUnderstandingScenarioClass, ServiceUnderstandingAggregate>
  >
}

const factualPayloadSchemaByType: Record<
  FactualServiceEventType,
  z.ZodType<ServiceEventPayload>
> = {
  SERVICE_STARTED: serviceStartedPayloadSchema,
  SERVICE_ENDED: serviceEndedPayloadSchema,
  AGENDA_ITEM_DISPLAYED: agendaItemDisplayedPayloadSchema,
  SLIDE_DISPLAYED: slideDisplayedPayloadSchema,
  SONG_STARTED: songBoundaryPayloadSchema,
  SONG_ENDED: songBoundaryPayloadSchema,
  OUTPUT_MODE_CHANGED: outputModeChangedPayloadSchema,
  OPERATOR_ACTION: operatorActionPayloadSchema
}

export const replayServiceEventSchema = z
  .object({
    serviceUs: z.number().int().nonnegative(),
    id: z.string().min(1),
    eventType: z.enum(FACTUAL_SERVICE_EVENT_TYPES),
    dataLevel: z.literal('FACTUAL'),
    source: z.enum(['OPERATOR', 'SYSTEM', 'FALLBACK']),
    payload: z.unknown()
  })
  .strict()
  .superRefine((event, context) => {
    const schema = factualPayloadSchemaByType[event.eventType]
    const parsed = schema.safeParse(event.payload)
    if (!parsed.success) {
      context.addIssue({
        code: 'custom',
        path: ['payload'],
        message: parsed.error.message
      })
    }
  })

export const replayTranscriptSegmentSchema = z
  .object({
    id: z.string().min(1),
    startServiceUs: z.number().int().nonnegative(),
    text: z.string(),
    endServiceUs: z.number().int().nonnegative().nullable().optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    language: z.string().nullable().optional(),
    supersedesSegmentId: z.string().min(1).nullable().optional()
  })
  .strict()
  .superRefine((segment, context) => {
    if (segment.endServiceUs != null && segment.endServiceUs < segment.startServiceUs) {
      context.addIssue({
        code: 'custom',
        path: ['endServiceUs'],
        message: 'endServiceUs must be >= startServiceUs'
      })
    }
  })

export const replayPlanItemSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(['song', 'scripture', 'presentation', 'media', 'other']),
    title: z.string()
  })
  .strict()

export const replayPlanSnapshotSchema = z
  .object({
    planId: z.string().nullable(),
    items: z.array(replayPlanItemSchema)
  })
  .strict()

export const operatorPhaseAnchorSchema = z
  .object({
    id: z.string().min(1),
    serviceUs: z.number().int().nonnegative(),
    phase: z.enum(SERVICE_PHASES)
  })
  .strict()

export const groundTruthPhaseIntervalSchema = z
  .object({
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative(),
    phase: z.enum(SERVICE_PHASES)
  })
  .strict()

export const groundTruthTopicIntervalSchema = z
  .object({
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative(),
    topicId: z.string().min(1),
    label: z.string().min(1)
  })
  .strict()

export const groundTruthFactEvidenceSchema = z
  .object({
    id: z.string().min(1),
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative().nullable().optional(),
    claimText: z.string().min(1),
    evidenceSegmentIds: z.array(z.string().min(1))
  })
  .strict()
  .superRefine((fact, context) => {
    if (fact.endServiceUs != null && fact.endServiceUs < fact.startServiceUs) {
      context.addIssue({
        code: 'custom',
        path: ['endServiceUs'],
        message: 'endServiceUs must be >= startServiceUs'
      })
    }
  })

export const groundTruthNoteCitationSchema = z
  .object({
    noteId: z.string().min(1),
    claimText: z.string().min(1),
    citedEvidenceIds: z.array(z.string().min(1)),
    unsupported: z.boolean().optional()
  })
  .strict()

export const serviceUnderstandingFixtureCaseSchema = z
  .object({
    id: z.string().min(1),
    description: z.string().min(1),
    scenarioClass: z.enum(SERVICE_UNDERSTANDING_SCENARIO_CLASSES),
    factualEvents: z.array(replayServiceEventSchema),
    transcriptSegments: z.array(replayTranscriptSegmentSchema),
    corrections: z.array(replayTranscriptSegmentSchema).optional(),
    planSnapshot: replayPlanSnapshotSchema.nullable().optional(),
    operatorPhaseAnchors: z.array(operatorPhaseAnchorSchema).optional(),
    groundTruthPhases: z.array(groundTruthPhaseIntervalSchema).min(1),
    groundTruthTopics: z.array(groundTruthTopicIntervalSchema).optional(),
    groundTruthFacts: z.array(groundTruthFactEvidenceSchema).optional(),
    groundTruthNotes: z.array(groundTruthNoteCitationSchema).optional()
  })
  .strict()

export const serviceUnderstandingProvenanceSchema = z
  .object({
    source: z.enum(['synthetic', 'redacted', 'licensed', 'local_consented']),
    description: z.string().min(1),
    createdAt: z.string().min(1),
    language: z.string().min(1),
    retentionExportPolicy: z.string().min(1),
    licence: z.string().optional(),
    consent: z.string().optional()
  })
  .strict()
  .superRefine((provenance, context) => {
    if (provenance.source === 'local_consented' && !provenance.consent?.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['consent'],
        message: 'local_consented provenance requires a consent record'
      })
    }
    if (
      (provenance.source === 'licensed' || provenance.source === 'synthetic') &&
      !provenance.licence?.trim()
    ) {
      context.addIssue({
        code: 'custom',
        path: ['licence'],
        message: `${provenance.source} provenance requires a licence field`
      })
    }
  })

export const serviceUnderstandingFixtureBundleSchema = z
  .object({
    version: z.literal(SERVICE_UNDERSTANDING_FIXTURE_VERSION),
    provenance: serviceUnderstandingProvenanceSchema,
    cases: z.array(serviceUnderstandingFixtureCaseSchema).min(1)
  })
  .strict()
