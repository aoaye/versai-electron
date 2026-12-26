import { z } from 'zod'

/** Closed union for service run lifecycle. */
export type ServiceRunStatus = 'ACTIVE' | 'ENDED' | 'INTERRUPTED'

/** How the run boundary was created. */
export type ServiceRunStartSource = 'EXPLICIT' | 'FIRST_LIVE' | 'RECORDING' | 'TRANSCRIPTION'

/**
 * Architecture data levels. FACTUAL is operator/system observation.
 * INTERPRETED covers lyric-tracker (VRS-167) and phase-recognition (VRS-220) events;
 * SYNTHESIZED remains reserved.
 */
export type ServiceEventDataLevel = 'FACTUAL' | 'INTERPRETED' | 'SYNTHESIZED'

export type ServiceEventType =
  | 'SERVICE_STARTED'
  | 'SERVICE_ENDED'
  | 'AGENDA_ITEM_DISPLAYED'
  | 'SLIDE_DISPLAYED'
  | 'SONG_STARTED'
  | 'SONG_ENDED'
  | 'OUTPUT_MODE_CHANGED'
  | 'OPERATOR_ACTION'
  | 'LYRIC_TRACKER_STATE_CHANGED'
  | 'SONG_POSITION_INFERRED'
  | 'SERVICE_PHASE_CHANGED'

/** Who produced the observation. */
export type ServiceEventSource = 'OPERATOR' | 'SYSTEM' | 'FALLBACK'

export type OperatorActionKind =
  | 'take'
  | 'next'
  | 'previous'
  | 'hot-take'
  | 'blackout'
  | 'clear'
  | 'logo'
  | 'freeze'
  | 'output-mode'
  | 'start-service'
  | 'end-service'
  | 'stage-message'
  | 'stage-timer'
  | 'stage-route'

export type ServiceClockMs = number

export function serviceClockMsFromWall(nowMs: number, runStartedAtMs: number): ServiceClockMs {
  return Math.max(0, Math.floor(nowMs - runStartedAtMs))
}

export function assertServiceClockMs(value: number): ServiceClockMs {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid service clock ms: ${value}`)
  }
  return value
}

export interface ServiceRun {
  id: string
  planId: string | null
  title: string
  startedAt: Date
  endedAt: Date | null
  startSource: ServiceRunStartSource
  status: ServiceRunStatus
  createdAt: Date
  /** Immutable freeze captured at start (VRS-188). Null on legacy / pre-freeze rows. */
  capabilitySnapshot: import('./capabilities/runSnapshot').ServiceRunCapabilitySnapshot | null
  /** Optional Service Review metadata (VRS-423). */
  series?: string | null
  serviceType?: string | null
  tags?: string[]
  /** Original service clock coordinates. Null keeps the corresponding media boundary. */
  trimStartMs?: number | null
  trimEndMs?: number | null
}

const payloadVersionSchema = z.literal(1)

export const serviceStartedPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  startSource: z.enum(['EXPLICIT', 'FIRST_LIVE', 'RECORDING', 'TRANSCRIPTION']),
  title: z.string().optional(),
  planId: z.string().nullable().optional()
})

export const serviceEndedPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  reason: z.enum(['EXPLICIT', 'DISCARD']).optional()
})

export const SCRIPTURE_TRIGGER_SOURCES = [
  'live_suggestion',
  'manual_search',
  'planned_agenda'
] as const
export type ScriptureTriggerSource = (typeof SCRIPTURE_TRIGGER_SOURCES)[number]

export const agendaItemDisplayedPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  itemId: z.string().min(1),
  itemType: z.enum(['song', 'scripture', 'presentation', 'media', 'other']),
  title: z.string().optional(),
  triggerSource: z.enum(SCRIPTURE_TRIGGER_SOURCES).optional()
})

export const slideDisplayedPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  slideId: z.string().min(1),
  itemId: z.string().optional(),
  textPreview: z.string().optional()
})

export const songBoundaryPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  itemId: z.string().min(1),
  title: z.string().optional()
})

export const outputModeChangedPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  mode: z.enum(['live', 'blackout', 'logo', 'clear']),
  previousMode: z.enum(['live', 'blackout', 'logo', 'clear']).optional()
})

export const operatorActionPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  action: z.enum([
    'take',
    'next',
    'previous',
    'hot-take',
    'blackout',
    'clear',
    'logo',
    'freeze',
    'output-mode',
    'start-service',
    'end-service',
    'stage-message',
    'stage-timer',
    'stage-route'
  ]),
  detail: z.string().optional()
})

export const lyricTrackerInterpretedPayloadSchema = z.object({
  payloadVersion: payloadVersionSchema,
  mode: z.string().min(1),
  policyVersion: z.number().int().nonnegative(),
  sourceEventIds: z.array(z.string()),
  occurrenceId: z.string().nullable().optional(),
  slideId: z.string().nullable().optional(),
  lineId: z.string().nullable().optional(),
  itemId: z.string().nullable().optional(),
  songId: z.string().nullable().optional()
})

/**
 * Closed phase labels — duplicated from `serviceUnderstanding/replay/types` SERVICE_PHASES
 * to avoid a circular import (replay/types imports this module).
 */
const SERVICE_PHASE_PAYLOAD_ENUM = [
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

export const servicePhaseChangedPayloadSchema = z
  .object({
    payloadVersion: payloadVersionSchema,
    phase: z.enum(SERVICE_PHASE_PAYLOAD_ENUM),
    previousPhase: z.enum(SERVICE_PHASE_PAYLOAD_ENUM).nullable().optional(),
    confidence: z.number().min(0).max(1),
    evidenceIds: z.array(z.string()),
    analysisRunId: z.string().nullable(),
    recognizerVersion: z.string().min(1),
    configVersion: z.string().min(1),
    transitionReason: z.string().nullable().optional(),
    supersedesEventId: z.string().nullable().optional()
  })
  .strict()

export type ServiceStartedPayload = z.infer<typeof serviceStartedPayloadSchema>
export type ServiceEndedPayload = z.infer<typeof serviceEndedPayloadSchema>
export type AgendaItemDisplayedPayload = z.infer<typeof agendaItemDisplayedPayloadSchema>
export type SlideDisplayedPayload = z.infer<typeof slideDisplayedPayloadSchema>
export type SongBoundaryPayload = z.infer<typeof songBoundaryPayloadSchema>
export type OutputModeChangedPayload = z.infer<typeof outputModeChangedPayloadSchema>
export type OperatorActionPayload = z.infer<typeof operatorActionPayloadSchema>
export type LyricTrackerInterpretedPayload = z.infer<typeof lyricTrackerInterpretedPayloadSchema>
export type ServicePhaseChangedPayload = z.infer<typeof servicePhaseChangedPayloadSchema>

export type ServiceEventPayload =
  | ServiceStartedPayload
  | ServiceEndedPayload
  | AgendaItemDisplayedPayload
  | SlideDisplayedPayload
  | SongBoundaryPayload
  | OutputModeChangedPayload
  | OperatorActionPayload
  | LyricTrackerInterpretedPayload
  | ServicePhaseChangedPayload

const payloadSchemaByType: Record<ServiceEventType, z.ZodType<ServiceEventPayload>> = {
  SERVICE_STARTED: serviceStartedPayloadSchema,
  SERVICE_ENDED: serviceEndedPayloadSchema,
  AGENDA_ITEM_DISPLAYED: agendaItemDisplayedPayloadSchema,
  SLIDE_DISPLAYED: slideDisplayedPayloadSchema,
  SONG_STARTED: songBoundaryPayloadSchema,
  SONG_ENDED: songBoundaryPayloadSchema,
  OUTPUT_MODE_CHANGED: outputModeChangedPayloadSchema,
  OPERATOR_ACTION: operatorActionPayloadSchema,
  LYRIC_TRACKER_STATE_CHANGED: lyricTrackerInterpretedPayloadSchema,
  SONG_POSITION_INFERRED: lyricTrackerInterpretedPayloadSchema,
  SERVICE_PHASE_CHANGED: servicePhaseChangedPayloadSchema
}

export function parseServiceEventPayload(
  eventType: ServiceEventType,
  payload: unknown
): ServiceEventPayload {
  const schema = payloadSchemaByType[eventType]
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw new Error(`Invalid payload for ${eventType}: ${parsed.error.message}`)
  }
  return parsed.data
}

export function validateServiceEventPayload(
  eventType: ServiceEventType,
  payload: unknown
): payload is ServiceEventPayload {
  return payloadSchemaByType[eventType].safeParse(payload).success
}

export interface ServiceEvent {
  id: string
  serviceRunId: string
  sequence: number
  eventType: ServiceEventType
  dataLevel: ServiceEventDataLevel
  source: ServiceEventSource
  startMs: ServiceClockMs
  endMs: ServiceClockMs | null
  observedAt: Date
  confidence: number | null
  payload: ServiceEventPayload
  parentEventId: string | null
  supersedesEventId: string | null
  createdAt: Date
}

export interface ServiceEventInput {
  eventType: ServiceEventType
  dataLevel?: ServiceEventDataLevel
  source: ServiceEventSource
  startMs?: ServiceClockMs
  endMs?: ServiceClockMs | null
  observedAt?: Date
  confidence?: number | null
  payload: ServiceEventPayload
  parentEventId?: string | null
  supersedesEventId?: string | null
}

/** Immutable plan items captured at service start (VRS-222). */
export interface StartServiceRunPlanSnapshotItem {
  id?: string
  position: number
  type: 'song' | 'scripture' | 'presentation' | 'media' | 'other' | 'slide'
  title: string
  linkedResourceId?: string | null
  linkedResourceKind?: 'song' | 'scripture' | 'presentation' | 'media' | 'other' | 'slide' | null
  plannedDurationServiceUs?: number | null
}

export interface StartServiceRunInput {
  title: string
  planId?: string | null
  startSource: ServiceRunStartSource
  startedAt?: Date
  /** Explicit Start acknowledgement from production preflight (VRS-182). */
  preflight?: {
    completed: boolean
    acknowledgedWarningIds?: string[]
  }
  /**
   * Optional plan snapshot at run start. Immutable for the life of the run;
   * later plan edits must not rewrite this (VRS-222).
   */
  planSnapshot?: {
    planId?: string | null
    items: StartServiceRunPlanSnapshotItem[]
  }
  /**
   * Optional per-session transcript retention override from the Start Service dialog (VRS-422).
   * When omitted, the global `transcriptRetentionMode` setting applies.
   */
  transcriptRetentionMode?: 'OFF' | 'SESSION_ONLY' | 'SAVE_LOCAL'
}

export interface ListServiceEventsOptions {
  afterSequence?: number
  limit?: number
}

export const SERVICE_EVENT_TYPES = [
  'SERVICE_STARTED',
  'SERVICE_ENDED',
  'AGENDA_ITEM_DISPLAYED',
  'SLIDE_DISPLAYED',
  'SONG_STARTED',
  'SONG_ENDED',
  'OUTPUT_MODE_CHANGED',
  'OPERATOR_ACTION',
  'LYRIC_TRACKER_STATE_CHANGED',
  'SONG_POSITION_INFERRED',
  'SERVICE_PHASE_CHANGED'
] as const satisfies readonly ServiceEventType[]

/** Event types that may be persisted as INTERPRETED (lyric VRS-167 + phase VRS-220). */
export const INTERPRETED_SERVICE_EVENT_TYPES = [
  'LYRIC_TRACKER_STATE_CHANGED',
  'SONG_POSITION_INFERRED',
  'SERVICE_PHASE_CHANGED'
] as const satisfies readonly ServiceEventType[]

export function isInterpretedServiceEventType(eventType: ServiceEventType): boolean {
  return (INTERPRETED_SERVICE_EVENT_TYPES as readonly string[]).includes(eventType)
}
