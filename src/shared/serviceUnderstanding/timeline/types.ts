import { z } from 'zod'
import type {
  ServiceEventDataLevel,
  ServiceEventPayload,
  ServiceEventSource,
  ServiceEventType
} from '../../serviceEvents'
import { SERVICE_PHASES, type ServicePhaseLabel } from '../types'

/** Re-export closed phase set — single source of truth lives in `serviceUnderstanding/types`. */
export { SERVICE_PHASES, NAMED_SERVICE_PHASES, type ServicePhaseLabel } from '../types'

/**
 * Replay-friendly event shape for the segmenter.
 * `startServiceUs` is derived from `startMs * 1000` when normalizing ServiceEvent.
 */
export interface TimelineSourceEvent {
  id: string
  sequence: number
  eventType: ServiceEventType
  dataLevel: ServiceEventDataLevel
  source: ServiceEventSource
  /** Canonical service-relative µs (from startMs × 1000). */
  startServiceUs: number
  endServiceUs: number | null
  startMs: number
  endMs: number | null
  confidence: number | null
  payload: ServiceEventPayload
  supersedesEventId: string | null
  parentEventId?: string | null
}

/** Explicit clock gap / discontinuity interval in service µs (half-open). */
export interface TimelineClockGapInterval {
  startServiceUs: number
  endServiceUs: number
  kind: 'GAP' | 'CLOCK_DISCONTINUITY'
  reason?: string | null
}

export const TIMELINE_FEATURE_ID = 'service-understanding' as const
export const TIMELINE_TASK_ID = 'timeline-projection' as const
/** Pinned default timeline projection profile (Slice A contracts). */
export const TIMELINE_CONFIG_VERSION = 'timeline-projection-v1' as const

export const SERVICE_TIMELINE_SEGMENT_KINDS = ['PHASE', 'GAP', 'CLOCK_DISCONTINUITY'] as const
export type ServiceTimelineSegmentKind = (typeof SERVICE_TIMELINE_SEGMENT_KINDS)[number]

export const TIMELINE_LINKED_RESOURCE_KINDS = [
  'song',
  'scripture',
  'presentation',
  'slide'
] as const
export type TimelineLinkedResourceKind = (typeof TIMELINE_LINKED_RESOURCE_KINDS)[number]

/**
 * FACTUAL song / scripture / presentation / slide occurrence nested under a
 * timeline segment by service-µs overlap. Never invented without FACTUAL events.
 */
export interface TimelineLinkedResource {
  kind: TimelineLinkedResourceKind
  /** Resource identity (itemId / slideId). */
  resourceId: string
  title?: string
  startServiceUs: number
  /** Null while the occurrence is still open. */
  endServiceUs: number | null
  /** FACTUAL event ids that justify this attachment. */
  evidenceEventIds: string[]
}

export const TIMELINE_OVERRIDE_KINDS = [
  'relabel',
  'split',
  'merge',
  'adjust_boundary',
  'mark_unknown'
] as const
export type TimelineOverrideKind = (typeof TIMELINE_OVERRIDE_KINDS)[number]

/**
 * Append-only operator correction (Slice B persistence). Contracts exist in Slice A
 * so regenerators and IPC can share types without inventing a second schema later.
 */
export interface TimelineOverride {
  id: string
  timelineVersionId: string
  kind: TimelineOverrideKind
  targetSegmentIds: string[]
  startServiceUs?: number | null
  endServiceUs?: number | null
  phase?: ServicePhaseLabel | null
  note?: string | null
  createdAt: Date
}

export const TIMELINE_CONFLICT_KINDS = [
  'stale_anchor',
  'missing_segment',
  'boundary_mismatch',
  'phase_mismatch'
] as const
export type TimelineConflictKind = (typeof TIMELINE_CONFLICT_KINDS)[number]

/** Conflict reported when a stale override cannot be reapplied after regenerate. */
export interface TimelineConflict {
  id: string
  overrideId: string
  kind: TimelineConflictKind
  detail: string
  createdAt: Date
}

export interface ServiceTimelineSegment {
  id: string
  kind: ServiceTimelineSegmentKind
  /** Set for PHASE segments; null for GAP / CLOCK_DISCONTINUITY. */
  phase: ServicePhaseLabel | null
  startServiceUs: number
  /** Null only while a live open segment exists; post-service builds close ends. */
  endServiceUs: number | null
  confidence: number | null
  /** Phase tip / FACTUAL evidence event ids cited by this segment. */
  evidenceEventIds: string[]
  linkedResources: TimelineLinkedResource[]
  analysisRunId: string | null
  configVersion: string
}

/** Immutable projected timeline version envelope (Slice B will persist). */
export interface ServiceTimeline {
  id: string
  serviceRunId: string
  version: number
  featureId: typeof TIMELINE_FEATURE_ID
  taskId: typeof TIMELINE_TASK_ID
  configVersion: string
  analysisRunId: string | null
  segments: ServiceTimelineSegment[]
  createdAt: Date
}

/** Version envelope without segment payload (paged reads). */
export type ServiceTimelineVersion = Omit<ServiceTimeline, 'segments'>

export interface ListTimelineSegmentsOptions {
  afterSequence?: number
  limit?: number
}

/** Compact summary for review / notes consumers (Slice C). */
export interface ServiceTimelineSummary {
  timelineVersionId: string
  serviceRunId: string
  version: number
  segmentCount: number
  phaseSegmentCount: number
  gapCount: number
  clockDiscontinuityCount: number
  linkedResourceCount: number
  overrideCount: number
  conflictCount: number
  /** Span from first segment start to last segment end in service µs; null when empty. */
  durationServiceUs: number | null
}

export const appendTimelineOverrideInputSchema = z
  .object({
    serviceRunId: z.string().min(1),
    kind: z.enum(TIMELINE_OVERRIDE_KINDS),
    targetSegmentIds: z.array(z.string().min(1)).min(1),
    startServiceUs: z.number().int().nonnegative().nullable().optional(),
    endServiceUs: z.number().int().nonnegative().nullable().optional(),
    phase: z.enum(SERVICE_PHASES).nullable().optional(),
    note: z.string().nullable().optional()
  })
  .strict()

export type AppendTimelineOverrideInput = z.infer<typeof appendTimelineOverrideInputSchema>

export interface BuildTimelineResult {
  timeline: ServiceTimeline
  conflicts: TimelineConflict[]
}

export const timelineLinkedResourceSchema = z
  .object({
    kind: z.enum(TIMELINE_LINKED_RESOURCE_KINDS),
    resourceId: z.string().min(1),
    title: z.string().optional(),
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative().nullable(),
    evidenceEventIds: z.array(z.string().min(1))
  })
  .strict()

export const timelineOverrideSchema = z
  .object({
    id: z.string().min(1),
    timelineVersionId: z.string().min(1),
    kind: z.enum(TIMELINE_OVERRIDE_KINDS),
    targetSegmentIds: z.array(z.string().min(1)).min(1),
    startServiceUs: z.number().int().nonnegative().nullable().optional(),
    endServiceUs: z.number().int().nonnegative().nullable().optional(),
    phase: z.enum(SERVICE_PHASES).nullable().optional(),
    note: z.string().nullable().optional(),
    createdAt: z.coerce.date()
  })
  .strict()

export const timelineConflictSchema = z
  .object({
    id: z.string().min(1),
    overrideId: z.string().min(1),
    kind: z.enum(TIMELINE_CONFLICT_KINDS),
    detail: z.string().min(1),
    createdAt: z.coerce.date()
  })
  .strict()

export const serviceTimelineSegmentSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(SERVICE_TIMELINE_SEGMENT_KINDS),
    phase: z.enum(SERVICE_PHASES).nullable(),
    startServiceUs: z.number().int().nonnegative(),
    endServiceUs: z.number().int().nonnegative().nullable(),
    confidence: z.number().min(0).max(1).nullable(),
    evidenceEventIds: z.array(z.string().min(1)),
    linkedResources: z.array(timelineLinkedResourceSchema),
    analysisRunId: z.string().min(1).nullable(),
    configVersion: z.string().min(1)
  })
  .strict()

export const serviceTimelineSchema = z
  .object({
    id: z.string().min(1),
    serviceRunId: z.string().min(1),
    version: z.number().int().positive(),
    featureId: z.literal(TIMELINE_FEATURE_ID),
    taskId: z.literal(TIMELINE_TASK_ID),
    configVersion: z.string().min(1),
    analysisRunId: z.string().min(1).nullable(),
    segments: z.array(serviceTimelineSegmentSchema),
    createdAt: z.coerce.date()
  })
  .strict()
