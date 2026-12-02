import { and, asc, desc, eq, gt, inArray, max } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { getDb } from '../db'
import { serviceEvents, servicePlanSnapshots, serviceRuns } from '../schema'
import {
  assertServiceClockMs,
  isInterpretedServiceEventType,
  parseServiceEventPayload,
  serviceClockMsFromWall,
  type ListServiceEventsOptions,
  type ServiceEvent,
  type ServiceEventInput,
  type ServiceEventType,
  type ServiceRun,
  type StartServiceRunInput
} from '../../shared/serviceEvents'
import {
  parseRunCapabilitySnapshot,
  serializeRunCapabilitySnapshot,
  type ServiceRunCapabilitySnapshot
} from '../../shared/capabilities/runSnapshot'
import { clearServiceClock, getServiceClockStartMs, startServiceClock } from '../serviceClock'
import { cascadeArchiveSearchIndexesForRun } from './serviceArchiveRepository'
import { listDiarizationRunsForService } from './diarizationRepository'
import { purgeRunClusterCentroids } from '../../main/speakerDiarization/clusterCentroidStore'

function mapRun(row: typeof serviceRuns.$inferSelect): ServiceRun {
  let capabilitySnapshot: ServiceRun['capabilitySnapshot'] = null
  if (row.capabilitySnapshotJson) {
    try {
      capabilitySnapshot = parseRunCapabilitySnapshot(JSON.parse(row.capabilitySnapshotJson))
    } catch {
      capabilitySnapshot = null
    }
  }
  return {
    id: row.id,
    planId: row.planId ?? null,
    title: row.title,
    startedAt: row.startedAt,
    endedAt: row.endedAt ?? null,
    startSource: row.startSource as ServiceRun['startSource'],
    status: row.status as ServiceRun['status'],
    createdAt: row.createdAt,
    capabilitySnapshot
  }
}

function mapEvent(row: typeof serviceEvents.$inferSelect): ServiceEvent {
  const eventType = row.eventType as ServiceEventType
  let rawPayload: unknown
  try {
    rawPayload = JSON.parse(row.payloadJson)
  } catch {
    throw new Error(`Corrupt payload_json for event ${row.id}`)
  }
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    sequence: row.sequence,
    eventType,
    dataLevel: row.dataLevel as ServiceEvent['dataLevel'],
    source: row.source as ServiceEvent['source'],
    startMs: row.startMs,
    endMs: row.endMs ?? null,
    observedAt: row.observedAt,
    confidence: row.confidence ?? null,
    payload: parseServiceEventPayload(eventType, rawPayload),
    parentEventId: row.parentEventId ?? null,
    supersedesEventId: row.supersedesEventId ?? null,
    createdAt: row.createdAt
  }
}

function resolveStartMs(runStartedAt: Date, explicit?: number): number {
  if (explicit !== undefined) {
    return assertServiceClockMs(explicit)
  }
  const fromClock = getServiceClockStartMs()
  if (fromClock !== null) return fromClock
  return serviceClockMsFromWall(Date.now(), runStartedAt.getTime())
}

/**
 * Mark any ACTIVE runs as INTERRUPTED after process restart.
 * Does not write SERVICE_ENDED. Clears the in-memory service clock.
 */
export function markInterruptedOnStartup(): number {
  const db = getDb()
  clearServiceClock()
  const result = db
    .update(serviceRuns)
    .set({ status: 'INTERRUPTED' })
    .where(eq(serviceRuns.status, 'ACTIVE'))
    .run()
  return result.changes
}

export async function getOpenRun(): Promise<ServiceRun | null> {
  const db = getDb()
  const row = db
    .select()
    .from(serviceRuns)
    .where(inArray(serviceRuns.status, ['ACTIVE', 'INTERRUPTED']))
    .orderBy(desc(serviceRuns.startedAt))
    .get()
  if (!row) return null
  // Do not restart the performance.now origin from wall startedAt — the
  // in-memory clock from startRun is authoritative for ACTIVE; INTERRUPTED
  // runs must not fabricate monotonic continuity across restart (VRS-174).
  return mapRun(row)
}

export async function startRun(input: StartServiceRunInput): Promise<ServiceRun> {
  const db = getDb()
  const existing = db
    .select({ id: serviceRuns.id, status: serviceRuns.status })
    .from(serviceRuns)
    .where(inArray(serviceRuns.status, ['ACTIVE', 'INTERRUPTED']))
    .get()
  if (existing) {
    throw new Error(
      existing.status === 'INTERRUPTED'
        ? 'An interrupted service run must be ended or discarded before starting another.'
        : 'A service run is already active. End or discard it before starting another.'
    )
  }

  const now = input.startedAt ?? new Date()
  const id = randomUUID()
  const createdAt = now

  db.transaction((tx) => {
    tx.insert(serviceRuns)
      .values({
        id,
        planId: input.planId ?? null,
        title: input.title,
        startedAt: now,
        endedAt: null,
        startSource: input.startSource,
        status: 'ACTIVE',
        createdAt
      })
      .run()

    tx.insert(serviceEvents)
      .values({
        id: randomUUID(),
        serviceRunId: id,
        sequence: 1,
        eventType: 'SERVICE_STARTED',
        dataLevel: 'FACTUAL',
        source: input.startSource === 'EXPLICIT' ? 'OPERATOR' : 'FALLBACK',
        startMs: 0,
        endMs: null,
        observedAt: now,
        confidence: null,
        payloadJson: JSON.stringify({
          payloadVersion: 1,
          startSource: input.startSource,
          title: input.title,
          planId: input.planId ?? null
        }),
        parentEventId: null,
        supersedesEventId: null,
        createdAt: now
      })
      .run()

    if (input.planSnapshot) {
      const items = input.planSnapshot.items.map((item, index) => ({
        id: item.id ?? randomUUID(),
        position: item.position ?? index,
        type: item.type,
        title: item.title,
        linkedResourceId: item.linkedResourceId ?? null,
        linkedResourceKind: item.linkedResourceKind ?? item.type,
        plannedDurationServiceUs: item.plannedDurationServiceUs ?? null
      }))
      tx.insert(servicePlanSnapshots)
        .values({
          id: randomUUID(),
          serviceRunId: id,
          planId: input.planSnapshot.planId ?? input.planId ?? null,
          itemsJson: JSON.stringify(items),
          createdAt: now
        })
        .run()
    }
  })

  startServiceClock(id, now.getTime())

  const row = db.select().from(serviceRuns).where(eq(serviceRuns.id, id)).get()
  if (!row) throw new Error('Failed to create service run')
  return mapRun(row)
}

export async function endRun(
  runId: string,
  endedAt?: Date,
  options?: {
    /** Invoked after SERVICE_ENDED is inserted while the run is still ACTIVE. */
    afterServiceEndedWhileActive?: (event: ServiceEvent) => void | Promise<void>
  }
): Promise<ServiceRun> {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, runId)).get()
  if (!run) throw new Error('Service run not found')
  if (run.status === 'ENDED') throw new Error('Service run is already ended')

  const when = endedAt ?? new Date()
  // Interrupted runs must not invent monotonic continuity across downtime: stamp
  // SERVICE_ENDED at the last archived start_ms (or 0), never wall-elapsed since crash.
  const startMs =
    run.status === 'INTERRUPTED'
      ? (db
          .select({ maxStart: max(serviceEvents.startMs) })
          .from(serviceEvents)
          .where(eq(serviceEvents.serviceRunId, runId))
          .get()?.maxStart ?? 0)
      : resolveStartMs(run.startedAt)

  const endedEventId = randomUUID()
  db.transaction((tx) => {
    const seqRow = tx
      .select({ maxSeq: max(serviceEvents.sequence) })
      .from(serviceEvents)
      .where(eq(serviceEvents.serviceRunId, runId))
      .get()
    const nextSeq = (seqRow?.maxSeq ?? 0) + 1

    tx.insert(serviceEvents)
      .values({
        id: endedEventId,
        serviceRunId: runId,
        sequence: nextSeq,
        eventType: 'SERVICE_ENDED',
        dataLevel: 'FACTUAL',
        source: 'OPERATOR',
        startMs,
        endMs: null,
        observedAt: when,
        confidence: null,
        payloadJson: JSON.stringify({ payloadVersion: 1, reason: 'EXPLICIT' }),
        parentEventId: null,
        supersedesEventId: null,
        createdAt: when
      })
      .run()
  })

  const endedRow = db.select().from(serviceEvents).where(eq(serviceEvents.id, endedEventId)).get()
  if (!endedRow) throw new Error('Failed to insert SERVICE_ENDED')
  const endedEvent = mapEvent(endedRow)

  if (options?.afterServiceEndedWhileActive) {
    await options.afterServiceEndedWhileActive(endedEvent)
  }

  db.update(serviceRuns)
    .set({ status: 'ENDED', endedAt: when })
    .where(eq(serviceRuns.id, runId))
    .run()

  clearServiceClock()

  // VRS-218: SESSION_ONLY deletes private transcript/analysis rows; factual events remain.
  try {
    const { getSessionForRun, purgeTranscriptPrivateContent, closeTranscriptSession } =
      await import('./transcriptRepository')
    const session = await getSessionForRun(runId)
    if (session?.retentionMode === 'SESSION_ONLY') {
      await purgeTranscriptPrivateContent(runId)
    } else if (session && session.status === 'OPEN') {
      await closeTranscriptSession(session.id)
    }
  } catch (err) {
    console.warn('[transcript-persist] session-end cleanup failed', err)
  }

  const updated = db.select().from(serviceRuns).where(eq(serviceRuns.id, runId)).get()
  if (!updated) throw new Error('Service run not found after end')
  return mapRun(updated)
}

/** Persist the immutable capability freeze for an ACTIVE run (VRS-188). */
export function persistRunCapabilitySnapshot(
  runId: string,
  snapshot: ServiceRunCapabilitySnapshot
): void {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, runId)).get()
  if (!run) throw new Error('Service run not found')
  if (run.status !== 'ACTIVE') {
    throw new Error('Capability snapshot can only be bound to an ACTIVE run')
  }
  if (run.capabilitySnapshotJson) {
    throw new Error('Capability snapshot already bound for this run')
  }
  db.update(serviceRuns)
    .set({ capabilitySnapshotJson: serializeRunCapabilitySnapshot(snapshot) })
    .where(eq(serviceRuns.id, runId))
    .run()
}

/** Deletes an interrupted (or active) run and all events after explicit confirmation. */
export async function discardRun(runId: string): Promise<void> {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, runId)).get()
  if (!run) throw new Error('Service run not found')
  if (run.status === 'ENDED') {
    throw new Error('Ended runs cannot be discarded; they are part of archived history')
  }

  const priorDiarizationRuns = await listDiarizationRunsForService(runId).catch(() => [])

  // FTS virtual table has no FK cascade — clear searchable archive derivatives
  // (chunks + FTS + open jobs) before deleting the run row.
  cascadeArchiveSearchIndexesForRun(runId)

  db.delete(serviceRuns).where(eq(serviceRuns.id, runId)).run()
  for (const prior of priorDiarizationRuns) {
    purgeRunClusterCentroids(prior.id)
  }
  if (run.status === 'ACTIVE') {
    clearServiceClock()
  }
}

function appendEventsInTransaction(
  runId: string,
  events: ServiceEventInput[],
  runStartedAt: Date
): ServiceEvent[] {
  const db = getDb()
  const inserted: ServiceEvent[] = []

  db.transaction((tx) => {
    const seqRow = tx
      .select({ maxSeq: max(serviceEvents.sequence) })
      .from(serviceEvents)
      .where(eq(serviceEvents.serviceRunId, runId))
      .get()
    let nextSeq = (seqRow?.maxSeq ?? 0) + 1
    const now = new Date()

    for (const event of events) {
      parseServiceEventPayload(event.eventType, event.payload)
      const dataLevel = event.dataLevel ?? 'FACTUAL'
      if (dataLevel === 'FACTUAL') {
        // ok
      } else if (dataLevel === 'INTERPRETED' && isInterpretedServiceEventType(event.eventType)) {
        // Lyric (VRS-167) or phase (VRS-220) INTERPRETED events only.
      } else {
        throw new Error(
          'Only FACTUAL or lyric/phase INTERPRETED events are accepted in this version'
        )
      }
      if (event.supersedesEventId) {
        const prior = tx
          .select({ id: serviceEvents.id })
          .from(serviceEvents)
          .where(
            and(
              eq(serviceEvents.id, event.supersedesEventId),
              eq(serviceEvents.serviceRunId, runId)
            )
          )
          .get()
        if (!prior) {
          throw new Error('supersedes_event_id must reference an event in the same run')
        }
      }

      const startMs = resolveStartMs(runStartedAt, event.startMs)
      const observedAt = event.observedAt ?? now
      const id = randomUUID()
      const row = {
        id,
        serviceRunId: runId,
        sequence: nextSeq,
        eventType: event.eventType,
        dataLevel: event.dataLevel ?? 'FACTUAL',
        source: event.source,
        startMs,
        endMs: event.endMs ?? null,
        observedAt,
        confidence: event.confidence ?? null,
        payloadJson: JSON.stringify(event.payload),
        parentEventId: event.parentEventId ?? null,
        supersedesEventId: event.supersedesEventId ?? null,
        createdAt: now
      }
      tx.insert(serviceEvents).values(row).run()
      inserted.push(mapEvent(row as typeof serviceEvents.$inferSelect))
      nextSeq += 1
    }
  })

  return inserted
}

export async function append(runId: string, event: ServiceEventInput): Promise<ServiceEvent> {
  const [first] = await appendBatch(runId, [event])
  return first
}

export async function appendBatch(
  runId: string,
  events: ServiceEventInput[]
): Promise<ServiceEvent[]> {
  if (events.length === 0) return []
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, runId)).get()
  if (!run) throw new Error('Service run not found')
  if (run.status !== 'ACTIVE') {
    throw new Error('Events can only be appended to an ACTIVE service run')
  }
  return appendEventsInTransaction(runId, events, run.startedAt)
}

export async function list(
  runId: string,
  options: ListServiceEventsOptions = {}
): Promise<ServiceEvent[]> {
  const db = getDb()
  const afterSequence = options.afterSequence ?? 0
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 5000)

  const rows = db
    .select()
    .from(serviceEvents)
    .where(and(eq(serviceEvents.serviceRunId, runId), gt(serviceEvents.sequence, afterSequence)))
    .orderBy(asc(serviceEvents.sequence))
    .limit(limit)
    .all()

  return rows.map(mapEvent)
}
