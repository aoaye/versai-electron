import { z } from 'zod'

export const PLAN_ACTUAL_FEATURE_ID = 'service-understanding' as const
export const PLAN_ACTUAL_TASK_ID = 'plan-actual-alignment' as const
/** Pinned default plan↔actual alignment profile. */
export const PLAN_ACTUAL_CONFIG_VERSION = 'plan-actual-alignment-v1' as const

export const PLAN_SNAPSHOT_ITEM_KINDS = [
  'song',
  'scripture',
  'presentation',
  'media',
  'other',
  'slide'
] as const
export type PlanSnapshotItemKind = (typeof PLAN_SNAPSHOT_ITEM_KINDS)[number]

export const ALIGNMENT_OBSERVATIONS = [
  'MATCHED',
  'SKIPPED',
  'REPEATED',
  'ADDED',
  'REORDERED',
  'SHORTER',
  'LONGER',
  'UNRESOLVED'
] as const
export type AlignmentObservation = (typeof ALIGNMENT_OBSERVATIONS)[number]

export const ALIGNMENT_OVERRIDE_KINDS = ['confirm', 'unlink', 'remap'] as const
export type AlignmentOverrideKind = (typeof ALIGNMENT_OVERRIDE_KINDS)[number]

export const ALIGNMENT_CONFLICT_KINDS = [
  'stale_pair',
  'missing_planned',
  'missing_actual',
  'invalid_remap'
] as const
export type AlignmentConflictKind = (typeof ALIGNMENT_CONFLICT_KINDS)[number]

/**
 * Immutable planned item captured at service start.
 * Extends ReplayPlanItem spirit with stable linkage + order + optional duration.
 */
export interface PlanSnapshotItem {
  id: string
  position: number
  type: PlanSnapshotItemKind
  title: string
  /** Stable library/project identity when known (librarySongId or project item id). */
  linkedResourceId: string | null
  linkedResourceKind: PlanSnapshotItemKind | null
  /** Planned duration in service µs; usually null until plans carry timing. */
  plannedDurationServiceUs: number | null
}

export interface PlanSnapshot {
  id: string
  serviceRunId: string
  planId: string | null
  items: PlanSnapshotItem[]
  createdAt: Date
}

/** Input shape accepted at startRun (ids assigned on persist). */
export interface PlanSnapshotItemInput {
  id?: string
  position: number
  type: PlanSnapshotItemKind
  title: string
  linkedResourceId?: string | null
  linkedResourceKind?: PlanSnapshotItemKind | null
  plannedDurationServiceUs?: number | null
}

export interface CapturePlanSnapshotInput {
  planId?: string | null
  items: PlanSnapshotItemInput[]
}

/**
 * Flattened actual resource occurrence from timeline linkedResources
 * (or FACTUAL events when no timeline exists).
 */
export interface ActualOccurrence {
  id: string
  kind: PlanSnapshotItemKind
  resourceId: string
  title?: string
  startServiceUs: number
  endServiceUs: number | null
  /** Derived when both ends known. */
  durationServiceUs: number | null
  evidenceEventIds: string[]
}

export interface AlignmentPairEvidence {
  matchBasis: 'stable_id' | 'title_type' | 'override' | 'none' | 'actual_only'
  planPosition?: number
  actualOrder?: number
  titleKey?: string
  notes?: string
}

export interface AlignmentPair {
  id: string
  sequence: number
  plannedItemId: string | null
  actualOccurrenceId: string | null
  observation: AlignmentObservation
  confidence: number
  evidence: AlignmentPairEvidence
  plannedDurationUs: number | null
  actualDurationUs: number | null
}

export interface AlignmentOverride {
  id: string
  alignmentVersionId: string
  kind: AlignmentOverrideKind
  /** Pair id(s) the operator acted on. */
  targetPairIds: string[]
  /** For remap: planned item id to bind. */
  remappedPlannedItemId?: string | null
  /** For remap: actual occurrence id to bind. */
  remappedActualOccurrenceId?: string | null
  note?: string | null
  createdAt: Date
}

export interface AlignmentConflict {
  id: string
  overrideId: string
  kind: AlignmentConflictKind
  detail: string
  createdAt: Date
}

export interface PlanActualAlignment {
  id: string
  serviceRunId: string
  version: number
  planSnapshotId: string
  timelineVersionId: string | null
  featureId: typeof PLAN_ACTUAL_FEATURE_ID
  taskId: typeof PLAN_ACTUAL_TASK_ID
  configVersion: string
  analysisRunId: string | null
  pairs: AlignmentPair[]
  createdAt: Date
}

export type PlanActualAlignmentVersion = Omit<PlanActualAlignment, 'pairs'>

export interface PlanActualAlignmentSummary {
  alignmentVersionId: string
  serviceRunId: string
  version: number
  pairCount: number
  matchedCount: number
  skippedCount: number
  repeatedCount: number
  addedCount: number
  reorderedCount: number
  shorterCount: number
  longerCount: number
  unresolvedCount: number
  overrideCount: number
  conflictCount: number
  planItemCount: number
  actualOccurrenceCount: number
}

export interface ListAlignmentPairsOptions {
  afterSequence?: number
  limit?: number
}

export interface BuildAlignmentResult {
  alignment: PlanActualAlignment
  conflicts: AlignmentConflict[]
}

export const planSnapshotItemInputSchema = z
  .object({
    id: z.string().min(1).optional(),
    position: z.number().int().nonnegative(),
    type: z.enum(PLAN_SNAPSHOT_ITEM_KINDS),
    title: z.string(),
    linkedResourceId: z.string().min(1).nullable().optional(),
    linkedResourceKind: z.enum(PLAN_SNAPSHOT_ITEM_KINDS).nullable().optional(),
    plannedDurationServiceUs: z.number().int().nonnegative().nullable().optional()
  })
  .strict()

export const capturePlanSnapshotInputSchema = z
  .object({
    planId: z.string().min(1).nullable().optional(),
    items: z.array(planSnapshotItemInputSchema)
  })
  .strict()

export const appendAlignmentOverrideInputSchema = z
  .object({
    serviceRunId: z.string().min(1),
    kind: z.enum(ALIGNMENT_OVERRIDE_KINDS),
    targetPairIds: z.array(z.string().min(1)).min(1),
    remappedPlannedItemId: z.string().min(1).nullable().optional(),
    remappedActualOccurrenceId: z.string().min(1).nullable().optional(),
    note: z.string().nullable().optional()
  })
  .strict()

export type AppendAlignmentOverrideInput = z.infer<typeof appendAlignmentOverrideInputSchema>

export const planSnapshotItemSchema = z
  .object({
    id: z.string().min(1),
    position: z.number().int().nonnegative(),
    type: z.enum(PLAN_SNAPSHOT_ITEM_KINDS),
    title: z.string(),
    linkedResourceId: z.string().min(1).nullable(),
    linkedResourceKind: z.enum(PLAN_SNAPSHOT_ITEM_KINDS).nullable(),
    plannedDurationServiceUs: z.number().int().nonnegative().nullable()
  })
  .strict()

export const actualOccurrenceSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(PLAN_SNAPSHOT_ITEM_KINDS),
    resourceId: z.string().min(1),
    title: z.string().optional(),
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative().nullable(),
    durationServiceUs: z.number().int().nonnegative().nullable(),
    evidenceEventIds: z.array(z.string().min(1))
  })
  .strict()

export const alignmentPairSchema = z
  .object({
    id: z.string().min(1),
    sequence: z.number().int().positive(),
    plannedItemId: z.string().min(1).nullable(),
    actualOccurrenceId: z.string().min(1).nullable(),
    observation: z.enum(ALIGNMENT_OBSERVATIONS),
    confidence: z.number().min(0).max(1),
    evidence: z
      .object({
        matchBasis: z.enum(['stable_id', 'title_type', 'override', 'none', 'actual_only']),
        planPosition: z.number().int().nonnegative().optional(),
        actualOrder: z.number().int().nonnegative().optional(),
        titleKey: z.string().optional(),
        notes: z.string().optional()
      })
      .strict(),
    plannedDurationUs: z.number().int().nonnegative().nullable(),
    actualDurationUs: z.number().int().nonnegative().nullable()
  })
  .strict()
