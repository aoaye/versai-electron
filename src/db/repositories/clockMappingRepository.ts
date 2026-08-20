import { and, asc, eq, isNull } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { getDb } from '../db'
import { clockMappingSegments, serviceRuns } from '../schema'
import {
  CLOCK_MAPPING_SEGMENT_VERSION,
  assertServiceTimeUs,
  clockMappingSegmentInputSchema,
  type ClockMappingSegment,
  type ClockMappingSegmentInput,
  type ClockSourceKind
} from '../../shared/serviceClockMapping'

function mapSegment(row: typeof clockMappingSegments.$inferSelect): ClockMappingSegment {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    version: CLOCK_MAPPING_SEGMENT_VERSION,
    sourceKind: row.sourceKind as ClockSourceKind,
    sourceId: row.sourceId,
    sourceUnit: row.sourceUnit,
    sourceAnchor: row.sourceAnchor,
    serviceUsAnchor: row.serviceUsAnchor,
    rate: row.rate ?? null,
    sampleRate: row.sampleRate ?? null,
    frameRate: row.frameRate ?? null,
    dropFrame: row.dropFrame ?? null,
    offsetUs: row.offsetUs,
    driftEstimate: row.driftEstimate,
    uncertaintyUs: row.uncertaintyUs,
    observationStartUs: row.observationStartUs,
    observationEndUs: row.observationEndUs ?? null,
    quality: row.quality,
    discontinuityReason: row.discontinuityReason ?? null,
    supersedesSegmentId: row.supersedesSegmentId ?? null,
    createdAt: row.createdAt,
    closedAt: row.closedAt ?? null
  }
}

function assertActiveOrArchivedRun(runId: string): void {
  const db = getDb()
  const run = db
    .select({ id: serviceRuns.id })
    .from(serviceRuns)
    .where(eq(serviceRuns.id, runId))
    .get()
  if (!run) {
    throw new Error('Service run not found')
  }
}

/**
 * Append a new mapping segment. Append-only: never mutates prior rows' anchors.
 */
export async function appendSegment(input: ClockMappingSegmentInput): Promise<ClockMappingSegment> {
  const parsed = clockMappingSegmentInputSchema.parse(input)
  assertActiveOrArchivedRun(parsed.serviceRunId)
  assertServiceTimeUs(parsed.serviceUsAnchor)
  assertServiceTimeUs(parsed.observationStartUs ?? parsed.serviceUsAnchor)
  assertServiceTimeUs(parsed.uncertaintyUs)

  if (parsed.supersedesSegmentId) {
    const db = getDb()
    const prior = db
      .select({ id: clockMappingSegments.id, serviceRunId: clockMappingSegments.serviceRunId })
      .from(clockMappingSegments)
      .where(eq(clockMappingSegments.id, parsed.supersedesSegmentId))
      .get()
    if (!prior || prior.serviceRunId !== parsed.serviceRunId) {
      throw new Error('supersedesSegmentId must reference a segment in the same run')
    }
  }

  const id = parsed.id ?? randomUUID()
  const createdAt = parsed.createdAt ?? new Date()
  const observationEndUs = parsed.observationEndUs === undefined ? null : parsed.observationEndUs
  const closedAt = parsed.closedAt ?? (observationEndUs != null ? createdAt : null)

  const db = getDb()
  if (observationEndUs == null) {
    const openExisting = db
      .select({ id: clockMappingSegments.id })
      .from(clockMappingSegments)
      .where(
        and(
          eq(clockMappingSegments.serviceRunId, parsed.serviceRunId),
          eq(clockMappingSegments.sourceKind, parsed.sourceKind),
          eq(clockMappingSegments.sourceId, parsed.sourceId),
          isNull(clockMappingSegments.observationEndUs)
        )
      )
      .get()
    if (openExisting) {
      throw new Error(
        'An open mapping segment already exists for this source. Close it before appending another.'
      )
    }
  }

  db.insert(clockMappingSegments)
    .values({
      id,
      serviceRunId: parsed.serviceRunId,
      version: CLOCK_MAPPING_SEGMENT_VERSION,
      sourceKind: parsed.sourceKind,
      sourceId: parsed.sourceId,
      sourceUnit: parsed.sourceUnit,
      sourceAnchor: parsed.sourceAnchor,
      serviceUsAnchor: parsed.serviceUsAnchor,
      rate: parsed.rate ?? null,
      sampleRate: parsed.sampleRate ?? null,
      frameRate: parsed.frameRate ?? null,
      dropFrame: parsed.dropFrame ?? null,
      offsetUs: parsed.offsetUs,
      driftEstimate: parsed.driftEstimate,
      uncertaintyUs: parsed.uncertaintyUs,
      observationStartUs: parsed.observationStartUs ?? parsed.serviceUsAnchor,
      observationEndUs,
      quality: parsed.quality,
      discontinuityReason: parsed.discontinuityReason ?? null,
      supersedesSegmentId: parsed.supersedesSegmentId ?? null,
      createdAt,
      closedAt
    })
    .run()

  const row = db.select().from(clockMappingSegments).where(eq(clockMappingSegments.id, id)).get()
  if (!row) throw new Error('Failed to append clock mapping segment')
  return mapSegment(row)
}

/** Close an open segment by setting observation_end_us (anchors unchanged). */
export async function closeSegment(
  segmentId: string,
  observationEndUs: number,
  closedAt: Date = new Date()
): Promise<ClockMappingSegment> {
  const endUs = assertServiceTimeUs(observationEndUs)
  const db = getDb()
  const existing = db
    .select()
    .from(clockMappingSegments)
    .where(eq(clockMappingSegments.id, segmentId))
    .get()
  if (!existing) throw new Error('Clock mapping segment not found')
  if (existing.observationEndUs != null) {
    throw new Error('Clock mapping segment is already closed')
  }
  if (endUs < existing.observationStartUs) {
    throw new Error('Cannot close segment before its observation start')
  }

  db.update(clockMappingSegments)
    .set({ observationEndUs: endUs, closedAt })
    .where(eq(clockMappingSegments.id, segmentId))
    .run()

  const row = db
    .select()
    .from(clockMappingSegments)
    .where(eq(clockMappingSegments.id, segmentId))
    .get()
  if (!row) throw new Error('Clock mapping segment not found after close')
  return mapSegment(row)
}

export async function listByRun(serviceRunId: string): Promise<ClockMappingSegment[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(clockMappingSegments)
    .where(eq(clockMappingSegments.serviceRunId, serviceRunId))
    .orderBy(asc(clockMappingSegments.createdAt), asc(clockMappingSegments.observationStartUs))
    .all()
  return rows.map(mapSegment)
}

export async function getActiveSegment(
  serviceRunId: string,
  sourceKind: ClockSourceKind,
  sourceId: string
): Promise<ClockMappingSegment | null> {
  const db = getDb()
  const row = db
    .select()
    .from(clockMappingSegments)
    .where(
      and(
        eq(clockMappingSegments.serviceRunId, serviceRunId),
        eq(clockMappingSegments.sourceKind, sourceKind),
        eq(clockMappingSegments.sourceId, sourceId),
        isNull(clockMappingSegments.observationEndUs)
      )
    )
    .orderBy(asc(clockMappingSegments.createdAt))
    .get()
  return row ? mapSegment(row) : null
}
