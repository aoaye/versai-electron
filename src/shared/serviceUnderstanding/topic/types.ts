import { z } from 'zod'

export const TOPIC_FEATURE_ID = 'service-understanding' as const
export const TOPIC_TASK_ID = 'topic-detection' as const
/** Pinned default topic detector profile. */
export const TOPIC_CONFIG_VERSION = 'topic-detector-v1' as const

export const TOPIC_UNCLASSIFIED = 'UNCLASSIFIED' as const

/** Spoken-teaching timeline phases eligible for topic detection. */
export const SPOKEN_TEACHING_PHASES = ['SERMON', 'MINISTRY'] as const
export type SpokenTeachingPhase = (typeof SPOKEN_TEACHING_PHASES)[number]

/**
 * Closed sermon topic taxonomy (allowlist). Labels are operator-facing only;
 * model output must use ids.
 */
export const SERMON_TOPIC_TAXONOMY = [
  { id: 'sermon:gospel', label: 'Gospel' },
  { id: 'sermon:grace', label: 'Grace' },
  { id: 'sermon:faith', label: 'Faith' },
  { id: 'sermon:prayer', label: 'Prayer' },
  { id: 'sermon:discipleship', label: 'Discipleship' },
  { id: 'sermon:worship', label: 'Worship' },
  { id: 'sermon:holiness', label: 'Holiness' },
  { id: 'sermon:mission', label: 'Mission' },
  { id: 'sermon:community', label: 'Community' },
  { id: 'sermon:stewardship', label: 'Stewardship' }
] as const

export type SermonTopicTaxonomyId = (typeof SERMON_TOPIC_TAXONOMY)[number]['id']

export const SERMON_TOPIC_TAXONOMY_IDS = SERMON_TOPIC_TAXONOMY.map((t) => t.id) as [
  SermonTopicTaxonomyId,
  ...SermonTopicTaxonomyId[]
]

export type TopicTaxonomyId = SermonTopicTaxonomyId | typeof TOPIC_UNCLASSIFIED

export const topicTaxonomyIdSchema = z.enum([...SERMON_TOPIC_TAXONOMY_IDS, TOPIC_UNCLASSIFIED] as [
  TopicTaxonomyId,
  ...TopicTaxonomyId[]
])

export const TOPIC_OVERRIDE_KINDS = ['relabel', 'split', 'merge', 'dismiss'] as const
export type TopicOverrideKind = (typeof TOPIC_OVERRIDE_KINDS)[number]

export const TOPIC_CONFLICT_KINDS = [
  'stale_occurrence',
  'missing_occurrence',
  'invalid_split',
  'invalid_merge',
  'invalid_relabel'
] as const
export type TopicConflictKind = (typeof TOPIC_CONFLICT_KINDS)[number]

export interface TopicEvidence {
  evidenceSegmentIds: string[]
  scriptureOccurrenceIds: string[]
  keywordHits?: Partial<Record<SermonTopicTaxonomyId, number>>
  repetitionScore?: number
  cohesionScore?: number | null
  notes?: string
}

export interface TopicCandidate {
  id: string
  windowIndex: number
  startServiceUs: number
  endServiceUs: number
  taxonomyId: TopicTaxonomyId | null
  confidence: number
  evidence: TopicEvidence
  textLength: number
}

export interface TopicOccurrence {
  id: string
  sequence: number
  taxonomyId: TopicTaxonomyId
  startServiceUs: number
  endServiceUs: number
  confidence: number
  evidence: TopicEvidence
  /** Prior occurrences of the same taxonomy concept (revisits). */
  relatedOccurrenceIds: string[]
  configVersion: string
}

export interface TopicOverride {
  id: string
  topicVersionId: string
  kind: TopicOverrideKind
  targetOccurrenceIds: string[]
  /** For relabel: new taxonomy id (allowlist or UNCLASSIFIED). */
  relabelTaxonomyId?: TopicTaxonomyId | null
  /** For split: service µs cut point. */
  splitAtServiceUs?: number | null
  note?: string | null
  createdAt: Date
}

export interface TopicConflict {
  id: string
  overrideId: string
  kind: TopicConflictKind
  detail: string
  createdAt: Date
}

export interface TopicDetectionVersion {
  id: string
  serviceRunId: string
  version: number
  featureId: typeof TOPIC_FEATURE_ID
  taskId: typeof TOPIC_TASK_ID
  configVersion: string
  analysisRunId: string | null
  createdAt: Date
}

export interface TopicDetectionResult {
  id: string
  serviceRunId: string
  version: number
  featureId: typeof TOPIC_FEATURE_ID
  taskId: typeof TOPIC_TASK_ID
  configVersion: string
  analysisRunId: string | null
  occurrences: TopicOccurrence[]
  createdAt: Date
}

export interface TopicDetectionSummary {
  topicVersionId: string
  serviceRunId: string
  version: number
  occurrenceCount: number
  classifiedCount: number
  unclassifiedCount: number
  overrideCount: number
  conflictCount: number
}

export interface ListTopicOccurrencesOptions {
  afterSequence?: number
  limit?: number
}

export interface BuildTopicsResult {
  detection: TopicDetectionResult
  conflicts: TopicConflict[]
}

export interface ScriptureTopicOccurrence {
  id: string
  resourceId: string
  title?: string
  startServiceUs: number
  endServiceUs: number | null
}

/** Minimal transcript segment shape for the pure detector. */
export interface TopicTranscriptSegment {
  id: string
  text: string
  startServiceUs: number | null
  endServiceUs: number | null
}

/** Minimal PHASE segment shape for spoken-teaching interval collection. */
export interface TopicPhaseSegment {
  id: string
  kind: string
  phase: string | null
  startServiceUs: number
  endServiceUs: number | null
}

export const appendTopicOverrideInputSchema = z
  .object({
    serviceRunId: z.string().min(1),
    kind: z.enum(TOPIC_OVERRIDE_KINDS),
    targetOccurrenceIds: z.array(z.string().min(1)).min(1),
    relabelTaxonomyId: topicTaxonomyIdSchema.nullable().optional(),
    splitAtServiceUs: z.number().int().nonnegative().nullable().optional(),
    note: z.string().nullable().optional()
  })
  .strict()

export type AppendTopicOverrideInput = z.infer<typeof appendTopicOverrideInputSchema>

export const topicEvidenceSchema = z
  .object({
    evidenceSegmentIds: z.array(z.string().min(1)),
    scriptureOccurrenceIds: z.array(z.string().min(1)),
    keywordHits: z.record(z.string(), z.number()).optional(),
    repetitionScore: z.number().optional(),
    cohesionScore: z.number().nullable().optional(),
    notes: z.string().optional()
  })
  .strict()

export const topicOccurrenceSchema = z
  .object({
    id: z.string().min(1),
    sequence: z.number().int().positive(),
    taxonomyId: topicTaxonomyIdSchema,
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative(),
    confidence: z.number().min(0).max(1),
    evidence: topicEvidenceSchema,
    relatedOccurrenceIds: z.array(z.string().min(1)),
    configVersion: z.string().min(1)
  })
  .strict()
