import type { ScriptureTriggerSource } from '../serviceEvents'
import type { PlanSnapshotItemKind } from './planActual/types'

export type MaterializedOccurrenceKind = PlanSnapshotItemKind | 'slide'

export interface FactualMaterializeEvent {
  id: string
  dataLevel: string
  eventType: string
  startMs?: number
  startServiceUs?: number
  endServiceUs?: number | null
  payload: Record<string, unknown>
}

export interface FactualMaterializeSegment {
  linkedResources: ReadonlyArray<{
    kind: string
    resourceId: string
    title?: string
    startServiceUs: number
    endServiceUs: number | null
    evidenceEventIds?: readonly string[]
  }>
}

export interface FactualOccurrenceRecord {
  kind: MaterializedOccurrenceKind
  resourceId: string
  title?: string
  startServiceUs: number
  endServiceUs: number | null
  evidenceEventIds: string[]
  triggerSource?: ScriptureTriggerSource
}

export interface MaterializeFactualOccurrencesInput {
  events?: readonly FactualMaterializeEvent[]
  timelineSegments?: readonly FactualMaterializeSegment[]
  /** Duration for instant display events when `endServiceUs` is absent (e.g. `1` for timeline, `0` for alignment). */
  pointDisplayDurationUs?: number
  /** When true, an unmatched `SONG_ENDED` still emits a zero-duration occurrence (timeline behavior). */
  emitOrphanSongEnded?: boolean
  /** When true, `AGENDA_ITEM_DISPLAYED` with `itemType === 'song'` is included (facts behavior). */
  includeAgendaSongs?: boolean
  includeKinds?: readonly MaterializedOccurrenceKind[]
}

const VALID_PLAN_KINDS = new Set<string>(['song', 'scripture', 'presentation', 'media', 'other'])

function resolveEventStartUs(event: FactualMaterializeEvent): number {
  if (typeof event.startServiceUs === 'number') return event.startServiceUs
  return Math.trunc((event.startMs ?? 0) * 1000)
}

function normalizeKind(raw: unknown): MaterializedOccurrenceKind {
  if (typeof raw === 'string' && VALID_PLAN_KINDS.has(raw)) {
    return raw as PlanSnapshotItemKind
  }
  return 'other'
}

/**
 * Canonical event-to-occurrence materializer shared across timeline segmentation,
 * plan/actual alignment, factual claim extraction, and topic scripture lookup (CLN-14).
 */
export function materializeFactualOccurrences(
  input: MaterializeFactualOccurrencesInput
): FactualOccurrenceRecord[] {
  const pointDuration = input.pointDisplayDurationUs ?? 0
  const allowedKinds = input.includeKinds ? new Set(input.includeKinds) : null
  const out: FactualOccurrenceRecord[] = []
  const openSongs = new Map<string, FactualOccurrenceRecord>()

  if (input.timelineSegments) {
    for (const segment of input.timelineSegments) {
      for (const resource of segment.linkedResources) {
        if (!resource.resourceId) continue
        const kind = resource.kind === 'slide' ? 'slide' : normalizeKind(resource.kind)
        if (allowedKinds && !allowedKinds.has(kind)) continue
        out.push({
          kind,
          resourceId: resource.resourceId,
          title: resource.title,
          startServiceUs: resource.startServiceUs,
          endServiceUs: resource.endServiceUs,
          evidenceEventIds: resource.evidenceEventIds ? [...resource.evidenceEventIds] : []
        })
      }
    }
  }

  for (const event of input.events ?? []) {
    if (event.dataLevel !== 'FACTUAL') continue
    const startUs = resolveEventStartUs(event)

    if (event.eventType === 'SONG_STARTED') {
      const payload = event.payload as { itemId?: string; title?: string }
      if (!payload.itemId) continue
      if (allowedKinds && !allowedKinds.has('song')) continue
      const record: FactualOccurrenceRecord = {
        kind: 'song',
        resourceId: payload.itemId,
        title: payload.title,
        startServiceUs: startUs,
        endServiceUs: null,
        evidenceEventIds: [event.id]
      }
      openSongs.set(payload.itemId, record)
      out.push(record)
      continue
    }

    if (event.eventType === 'SONG_ENDED') {
      const payload = event.payload as { itemId?: string; title?: string }
      if (!payload.itemId) continue
      if (allowedKinds && !allowedKinds.has('song')) continue
      const open = openSongs.get(payload.itemId)
      if (open) {
        open.endServiceUs = startUs
        open.evidenceEventIds = [...open.evidenceEventIds, event.id]
        if (payload.title && !open.title) open.title = payload.title
        openSongs.delete(payload.itemId)
      } else if (input.emitOrphanSongEnded) {
        out.push({
          kind: 'song',
          resourceId: payload.itemId,
          title: payload.title,
          startServiceUs: startUs,
          endServiceUs: startUs,
          evidenceEventIds: [event.id]
        })
      }
      continue
    }

    if (event.eventType === 'AGENDA_ITEM_DISPLAYED') {
      const payload = event.payload as {
        itemId?: string
        itemType?: string
        title?: string
        triggerSource?: ScriptureTriggerSource
      }
      if (!payload.itemId) continue
      if (payload.itemType === 'song' && !input.includeAgendaSongs) continue
      const kind = normalizeKind(payload.itemType)
      if (allowedKinds && !allowedKinds.has(kind)) continue
      const endUs = event.endServiceUs ?? startUs + pointDuration
      out.push({
        kind,
        resourceId: payload.itemId,
        title: payload.title,
        startServiceUs: startUs,
        endServiceUs: endUs,
        evidenceEventIds: [event.id],
        ...(payload.triggerSource ? { triggerSource: payload.triggerSource } : {})
      })
      continue
    }

    if (event.eventType === 'SLIDE_DISPLAYED') {
      if (allowedKinds && !allowedKinds.has('slide')) continue
      const payload = event.payload as {
        slideId?: string
        title?: string
        textPreview?: string
      }
      if (!payload.slideId) continue
      const endUs = event.endServiceUs ?? startUs + pointDuration
      out.push({
        kind: 'slide',
        resourceId: payload.slideId,
        title: payload.title ?? payload.textPreview,
        startServiceUs: startUs,
        endServiceUs: endUs,
        evidenceEventIds: [event.id]
      })
    }
  }

  return out.sort((a, b) => {
    if (a.startServiceUs !== b.startServiceUs) return a.startServiceUs - b.startServiceUs
    return a.resourceId.localeCompare(b.resourceId)
  })
}
