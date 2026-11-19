import {
  INTERPRETED_SERVICE_EVENT_TYPES,
  type ServiceEventPayload,
  type ServiceEventSource,
  type ServiceEventType
} from '../serviceEvents'

/** Closed phase set matching VRS-220 labels. */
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
