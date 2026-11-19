import { randomUUID } from 'crypto'
import { and, asc, desc, eq } from 'drizzle-orm'
import { getDb } from '../db'
import {
  serviceTimelineSegments,
  serviceTimelineVersions,
  serviceRuns,
  timelineConflicts,
  timelineOverrides
} from '../schema'
import type { ServiceEvent, ServiceRun } from '../../shared/serviceEvents'
import {
  buildServiceTimelineSegments,
  mergeServiceTimelinePolicy,
  normalizeTimelineSourceEvent,
  reapplyOverrides,
  serviceUsFromEventStartMs,
  TIMELINE_CONFIG_VERSION,
  TIMELINE_FEATURE_ID,
  TIMELINE_TASK_ID,
  type ServiceTimeline,
  type ServiceTimelineSegment,
  type ServiceTimelineSummary,
  type ServiceTimelineVersion,
  type ListTimelineSegmentsOptions,
  type TimelineConflict,
  type BuildTimelineResult,
  type TimelineOverride,
  type TimelineOverrideKind
} from '../../shared/serviceUnderstanding/timeline'
export type { BuildTimelineResult } from '../../shared/serviceUnderstanding/timeline'
import type { ServicePhaseLabel } from '../../shared/serviceUnderstanding/replay/types'
import { clockGapIntervalsFromMappings } from '../../shared/serviceClockMapping'
import * as clockMappingRepository from './clockMappingRepository'
import * as serviceEventRepository from './serviceEventRepository'
import * as transcriptRepository from './transcriptRepository'

export interface AppendTimelineOverrideInput {
  kind: TimelineOverrideKind
  targetSegmentIds: string[]
  startServiceUs?: number | null
  endServiceUs?: number | null
  phase?: ServicePhaseLabel | null
  note?: string | null
}

export interface BuildTimelineOptions {
  /** When true, start/complete an analysis_runs envelope (caller gates on retention). */
  recordAnalysisRun?: boolean
}

function mapVersion(
  row: typeof serviceTimelineVersions.$inferSelect
): Omit<ServiceTimeline, 'segments'> {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    version: row.version,
    featureId: TIMELINE_FEATURE_ID,
    taskId: TIMELINE_TASK_ID,
    configVersion: row.configVersion,
    analysisRunId: row.analysisRunId ?? null,
    createdAt: row.createdAt
  }
}

function mapSegment(row: typeof serviceTimelineSegments.$inferSelect): ServiceTimelineSegment {
  return {
    id: row.id,
    kind: row.kind as ServiceTimelineSegment['kind'],
    phase: (row.phase as ServiceTimelineSegment['phase']) ?? null,
    startServiceUs: row.startServiceUs,
    endServiceUs: row.endServiceUs ?? null,
    confidence: row.confidence ?? null,
    evidenceEventIds: JSON.parse(row.evidenceEventIdsJson) as string[],
    linkedResources: JSON.parse(row.linkedResourcesJson),
    analysisRunId: null,
    configVersion: row.configVersion
  }
}

function mapOverride(row: typeof timelineOverrides.$inferSelect): TimelineOverride {
  return {
    id: row.id,
    timelineVersionId: row.timelineVersionId,
    kind: row.kind as TimelineOverrideKind,
    targetSegmentIds: JSON.parse(row.targetSegmentIdsJson) as string[],
    startServiceUs: row.startServiceUs ?? null,
    endServiceUs: row.endServiceUs ?? null,
    phase: (row.phase as ServicePhaseLabel | null) ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt
  }
}

function mapConflict(row: typeof timelineConflicts.$inferSelect): TimelineConflict {
  return {
    id: row.id,
    overrideId: row.overrideId,
    kind: row.kind as TimelineConflict['kind'],
    detail: row.detail,
    createdAt: row.createdAt
  }
}

function mapRun(row: typeof serviceRuns.$inferSelect): ServiceRun {
  return {
    id: row.id,
    planId: row.planId ?? null,
    title: row.title,
    startedAt: row.startedAt,
    endedAt: row.endedAt ?? null,
    startSource: row.startSource as ServiceRun['startSource'],
    status: row.status as ServiceRun['status'],
    createdAt: row.createdAt,
    capabilitySnapshot: null
  }
}

function inferBuildContext(
  run: ServiceRun,
  events: readonly ServiceEvent[]
): {
  endServiceUs: number | null
  interrupted: boolean
} {
  const endedEvent = [...events].reverse().find((e) => e.eventType === 'SERVICE_ENDED')
  const lastUs = events.reduce((max, e) => Math.max(max, serviceUsFromEventStartMs(e.startMs)), 0)
  return {
    endServiceUs: endedEvent ? serviceUsFromEventStartMs(endedEvent.startMs) : lastUs || null,
    interrupted: run.status === 'INTERRUPTED'
  }
}

async function loadEventsForRun(serviceRunId: string): Promise<ServiceEvent[]> {
  const events: ServiceEvent[] = []
  let afterSequence = 0
  const pageSize = 500
  for (;;) {
    const page = await serviceEventRepository.list(serviceRunId, {
      afterSequence,
      limit: pageSize
    })
    if (page.length === 0) break
    events.push(...page)
    afterSequence = page[page.length - 1]!.sequence
    if (page.length < pageSize) break
  }
  return events
}

function listOverridesForRun(serviceRunId: string): TimelineOverride[] {
  const db = getDb()
  return db
    .select()
    .from(timelineOverrides)
    .where(eq(timelineOverrides.serviceRunId, serviceRunId))
    .orderBy(asc(timelineOverrides.createdAt))
    .all()
    .map(mapOverride)
}

function nextVersionNumber(serviceRunId: string): number {
  const db = getDb()
  const row = db
    .select({ maxVersion: serviceTimelineVersions.version })
    .from(serviceTimelineVersions)
    .where(eq(serviceTimelineVersions.serviceRunId, serviceRunId))
    .orderBy(desc(serviceTimelineVersions.version))
    .get()
  return (row?.maxVersion ?? 0) + 1
}

function segmentsStructuralMatch(a: ServiceTimelineSegment, b: ServiceTimelineSegment): boolean {
  return (
    a.kind === b.kind && a.startServiceUs === b.startServiceUs && a.endServiceUs === b.endServiceUs
  )
}

function loadPersistedSegmentsById(serviceRunId: string): Map<string, ServiceTimelineSegment> {
  const db = getDb()
  const versions = db
    .select({ id: serviceTimelineVersions.id })
    .from(serviceTimelineVersions)
    .where(eq(serviceTimelineVersions.serviceRunId, serviceRunId))
    .all()

  const byId = new Map<string, ServiceTimelineSegment>()
  for (const version of versions) {
    const segments = db
      .select()
      .from(serviceTimelineSegments)
      .where(eq(serviceTimelineSegments.timelineVersionId, version.id))
      .all()
      .map(mapSegment)
    for (const segment of segments) {
      byId.set(segment.id, segment)
    }
  }
  return byId
}

/** Map override anchors from any persisted version onto freshly built segment ids. */
function remapOverrideTargets(
  overrides: readonly TimelineOverride[],
  persistedById: ReadonlyMap<string, ServiceTimelineSegment>,
  rebuiltSegments: readonly ServiceTimelineSegment[]
): TimelineOverride[] {
  return overrides.map((override) => ({
    ...override,
    targetSegmentIds: override.targetSegmentIds.map((targetId) => {
      const anchor = persistedById.get(targetId)
      if (!anchor) return targetId
      const match = rebuiltSegments.find((s) => segmentsStructuralMatch(anchor, s))
      return match?.id ?? targetId
    })
  }))
}

function persistTimelineVersion(input: {
  serviceRunId: string
  version: number
  analysisRunId: string | null
  segments: ServiceTimelineSegment[]
  conflicts: Omit<TimelineConflict, 'id' | 'createdAt'>[]
}): ServiceTimeline {
  const db = getDb()
  const now = new Date()
  const versionId = randomUUID()
  const policy = mergeServiceTimelinePolicy()
  const persistedSegments = input.segments.map((segment) => ({
    ...segment,
    id: randomUUID()
  }))

  db.transaction((tx) => {
    tx.update(serviceTimelineVersions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(serviceTimelineVersions.serviceRunId, input.serviceRunId),
          eq(serviceTimelineVersions.status, 'CURRENT')
        )
      )
      .run()

    tx.insert(serviceTimelineVersions)
      .values({
        id: versionId,
        serviceRunId: input.serviceRunId,
        version: input.version,
        featureId: TIMELINE_FEATURE_ID,
        taskId: TIMELINE_TASK_ID,
        configVersion: policy.configVersion,
        analysisRunId: input.analysisRunId,
        status: 'CURRENT',
        createdAt: now
      })
      .run()

    persistedSegments.forEach((segment, index) => {
      tx.insert(serviceTimelineSegments)
        .values({
          id: segment.id,
          timelineVersionId: versionId,
          sequence: index + 1,
          kind: segment.kind,
          phase: segment.phase,
          startServiceUs: segment.startServiceUs,
          endServiceUs: segment.endServiceUs,
          confidence: segment.confidence,
          evidenceEventIdsJson: JSON.stringify(segment.evidenceEventIds),
          linkedResourcesJson: JSON.stringify(segment.linkedResources),
          configVersion: segment.configVersion
        })
        .run()
    })

    for (const conflict of input.conflicts) {
      tx.insert(timelineConflicts)
        .values({
          id: randomUUID(),
          timelineVersionId: versionId,
          overrideId: conflict.overrideId,
          kind: conflict.kind,
          detail: conflict.detail,
          createdAt: now
        })
        .run()
    }
  })

  const row = db
    .select()
    .from(serviceTimelineVersions)
    .where(eq(serviceTimelineVersions.id, versionId))
    .get()
  if (!row) throw new Error('Failed to persist timeline version')

  return {
    ...mapVersion(row),
    segments: persistedSegments.map((s) => ({ ...s, analysisRunId: input.analysisRunId }))
  }
}

async function buildSegmentsFromRun(
  run: ServiceRun,
  events: readonly ServiceEvent[],
  analysisRunId: string | null
): Promise<ServiceTimelineSegment[]> {
  const { endServiceUs, interrupted } = inferBuildContext(run, events)
  const normalized = events.map(normalizeTimelineSourceEvent)
  const mappings = await clockMappingRepository.listByRun(run.id)
  const clockGapIntervals = clockGapIntervalsFromMappings(mappings)
  const segments = buildServiceTimelineSegments({
    events: normalized,
    endServiceUs,
    interrupted,
    clockGapIntervals
  })
  return segments.map((s) => ({ ...s, analysisRunId }))
}

async function startTimelineAnalysisRun(
  serviceRunId: string,
  eventCount: number,
  regenerate = false
): Promise<string> {
  const analysis = await transcriptRepository.startAnalysisRun({
    serviceRunId,
    featureId: TIMELINE_FEATURE_ID,
    taskId: TIMELINE_TASK_ID,
    configVersion: TIMELINE_CONFIG_VERSION,
    schemaVersion: '1',
    sourceHashes: {
      eventCount: String(eventCount),
      ...(regenerate ? { regenerate: 'true' } : {})
    }
  })
  return analysis.id
}

export async function buildAndPersistTimeline(
  serviceRunId: string,
  options: BuildTimelineOptions = {}
): Promise<BuildTimelineResult> {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const events = await loadEventsForRun(serviceRunId)
  let analysisRunId: string | null = null

  if (options.recordAnalysisRun) {
    analysisRunId = await startTimelineAnalysisRun(serviceRunId, events.length)
  }

  try {
    const baseSegments = await buildSegmentsFromRun(mapRun(run), events, analysisRunId)
    const version = nextVersionNumber(serviceRunId)
    const timeline = persistTimelineVersion({
      serviceRunId,
      version,
      analysisRunId,
      segments: baseSegments,
      conflicts: []
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    return { timeline, conflicts: [] }
  } catch (err) {
    if (analysisRunId) {
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, 'FAILED', String(err))
        .catch(() => undefined)
    }
    throw err
  }
}

export async function getCurrentTimeline(serviceRunId: string): Promise<ServiceTimeline | null> {
  const db = getDb()
  const version = db
    .select()
    .from(serviceTimelineVersions)
    .where(
      and(
        eq(serviceTimelineVersions.serviceRunId, serviceRunId),
        eq(serviceTimelineVersions.status, 'CURRENT')
      )
    )
    .orderBy(desc(serviceTimelineVersions.version))
    .get()
  if (!version) return null

  const segments = db
    .select()
    .from(serviceTimelineSegments)
    .where(eq(serviceTimelineSegments.timelineVersionId, version.id))
    .orderBy(asc(serviceTimelineSegments.sequence))
    .all()
    .map(mapSegment)

  return {
    ...mapVersion(version),
    segments: segments.map((s) => ({ ...s, analysisRunId: version.analysisRunId ?? null }))
  }
}

export async function getCurrentTimelineVersion(
  serviceRunId: string
): Promise<ServiceTimelineVersion | null> {
  const timeline = await getCurrentTimeline(serviceRunId)
  if (!timeline) return null
  const { segments, ...version } = timeline
  void segments
  return version
}

export async function listTimelineSegments(
  timelineVersionId: string,
  options?: ListTimelineSegmentsOptions
): Promise<ServiceTimelineSegment[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(serviceTimelineSegments)
    .where(eq(serviceTimelineSegments.timelineVersionId, timelineVersionId))
    .orderBy(asc(serviceTimelineSegments.sequence))
    .all()

  const version = db
    .select({ analysisRunId: serviceTimelineVersions.analysisRunId })
    .from(serviceTimelineVersions)
    .where(eq(serviceTimelineVersions.id, timelineVersionId))
    .get()
  const analysisRunId = version?.analysisRunId ?? null

  let filtered = rows
  if (options?.afterSequence !== undefined) {
    filtered = filtered.filter((row) => row.sequence > options.afterSequence!)
  }
  if (options?.limit !== undefined) {
    filtered = filtered.slice(0, options.limit)
  }
  return filtered.map((row) => ({
    ...mapSegment(row),
    analysisRunId
  }))
}

export async function getTimelineSummary(
  serviceRunId: string
): Promise<ServiceTimelineSummary | null> {
  const timeline = await getCurrentTimeline(serviceRunId)
  if (!timeline) return null

  const overrides = listOverridesForRun(serviceRunId)
  const conflicts = await listTimelineConflicts(timeline.id)

  let phaseSegmentCount = 0
  let gapCount = 0
  let clockDiscontinuityCount = 0
  let linkedResourceCount = 0
  let minStart: number | null = null
  let maxEnd: number | null = null

  for (const segment of timeline.segments) {
    if (segment.kind === 'PHASE') phaseSegmentCount += 1
    if (segment.kind === 'GAP') gapCount += 1
    if (segment.kind === 'CLOCK_DISCONTINUITY') clockDiscontinuityCount += 1
    linkedResourceCount += segment.linkedResources.length
    minStart =
      minStart == null ? segment.startServiceUs : Math.min(minStart, segment.startServiceUs)
    const end = segment.endServiceUs ?? segment.startServiceUs
    maxEnd = maxEnd == null ? end : Math.max(maxEnd, end)
  }

  return {
    timelineVersionId: timeline.id,
    serviceRunId: timeline.serviceRunId,
    version: timeline.version,
    segmentCount: timeline.segments.length,
    phaseSegmentCount,
    gapCount,
    clockDiscontinuityCount,
    linkedResourceCount,
    overrideCount: overrides.length,
    conflictCount: conflicts.length,
    durationServiceUs:
      minStart != null && maxEnd != null && maxEnd >= minStart ? maxEnd - minStart : null
  }
}

export async function listTimelineOverrides(serviceRunId: string): Promise<TimelineOverride[]> {
  return listOverridesForRun(serviceRunId)
}

export async function appendOverride(
  serviceRunId: string,
  input: AppendTimelineOverrideInput
): Promise<TimelineOverride> {
  const current = await getCurrentTimeline(serviceRunId)
  if (!current) throw new Error('No current timeline to attach override')

  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  db.insert(timelineOverrides)
    .values({
      id,
      serviceRunId,
      timelineVersionId: current.id,
      kind: input.kind,
      targetSegmentIdsJson: JSON.stringify(input.targetSegmentIds),
      startServiceUs: input.startServiceUs ?? null,
      endServiceUs: input.endServiceUs ?? null,
      phase: input.phase ?? null,
      note: input.note ?? null,
      createdAt: now
    })
    .run()

  const row = db.select().from(timelineOverrides).where(eq(timelineOverrides.id, id)).get()
  if (!row) throw new Error('Failed to append timeline override')
  return mapOverride(row)
}

export async function regenerateTimeline(
  serviceRunId: string,
  options: BuildTimelineOptions = {}
): Promise<BuildTimelineResult> {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const events = await loadEventsForRun(serviceRunId)
  let analysisRunId: string | null = null

  if (options.recordAnalysisRun) {
    analysisRunId = await startTimelineAnalysisRun(serviceRunId, events.length, true)
  }

  try {
    const baseSegments = await buildSegmentsFromRun(mapRun(run), events, analysisRunId)
    const overrides = listOverridesForRun(serviceRunId)
    const persistedById = loadPersistedSegmentsById(serviceRunId)
    const remapped = remapOverrideTargets(overrides, persistedById, baseSegments)
    const { segments, conflicts } = reapplyOverrides(baseSegments, remapped)
    const version = nextVersionNumber(serviceRunId)
    const timeline = persistTimelineVersion({
      serviceRunId,
      version,
      analysisRunId,
      segments,
      conflicts
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    const storedConflicts = db
      .select()
      .from(timelineConflicts)
      .where(eq(timelineConflicts.timelineVersionId, timeline.id))
      .all()
      .map(mapConflict)

    return { timeline, conflicts: storedConflicts }
  } catch (err) {
    if (analysisRunId) {
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, 'FAILED', String(err))
        .catch(() => undefined)
    }
    throw err
  }
}

export async function listTimelineConflicts(
  timelineVersionId: string
): Promise<TimelineConflict[]> {
  const db = getDb()
  return db
    .select()
    .from(timelineConflicts)
    .where(eq(timelineConflicts.timelineVersionId, timelineVersionId))
    .orderBy(asc(timelineConflicts.createdAt))
    .all()
    .map(mapConflict)
}
