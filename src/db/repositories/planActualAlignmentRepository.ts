import { randomUUID } from 'crypto'
import { and, asc, desc, eq } from 'drizzle-orm'
import { getDb } from '../db'
import {
  planActualAlignmentConflicts,
  planActualAlignmentOverrides,
  planActualAlignmentPairs,
  planActualAlignmentVersions,
  servicePlanSnapshots,
  serviceRuns
} from '../schema'
import {
  alignPlanToActual,
  flattenOccurrencesFromTimelineSegments,
  mergePlanActualPolicy,
  occurrenceIdFor,
  PLAN_ACTUAL_CONFIG_VERSION,
  PLAN_ACTUAL_FEATURE_ID,
  PLAN_ACTUAL_TASK_ID,
  reapplyAlignmentOverrides,
  type ActualOccurrence,
  type AlignmentConflict,
  type AlignmentOverride,
  type AlignmentOverrideKind,
  type AlignmentPair,
  type AlignmentPairEvidence,
  type BuildAlignmentResult,
  type CapturePlanSnapshotInput,
  type ListAlignmentPairsOptions,
  type PlanActualAlignment,
  type PlanActualAlignmentSummary,
  type PlanActualAlignmentVersion,
  type PlanSnapshot,
  type PlanSnapshotItem,
  type PlanSnapshotItemKind
} from '../../shared/serviceUnderstanding/planActual'
import type { ServiceEvent } from '../../shared/serviceEvents'
import { serviceUsFromEventStartMs } from '../../shared/serviceUnderstanding/timeline'
import * as serviceEventRepository from './serviceEventRepository'
import * as serviceTimelineRepository from './serviceTimelineRepository'
import * as transcriptRepository from './transcriptRepository'

export interface BuildAlignmentOptions {
  /** When true, start/complete an analysis_runs envelope (caller gates on retention). */
  recordAnalysisRun?: boolean
}

export interface AppendAlignmentOverrideRepoInput {
  kind: AlignmentOverrideKind
  targetPairIds: string[]
  remappedPlannedItemId?: string | null
  remappedActualOccurrenceId?: string | null
  note?: string | null
}

function mapSnapshot(row: typeof servicePlanSnapshots.$inferSelect): PlanSnapshot {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    planId: row.planId ?? null,
    items: JSON.parse(row.itemsJson) as PlanSnapshotItem[],
    createdAt: row.createdAt
  }
}

function mapVersion(
  row: typeof planActualAlignmentVersions.$inferSelect
): PlanActualAlignmentVersion {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    version: row.version,
    planSnapshotId: row.planSnapshotId,
    timelineVersionId: row.timelineVersionId ?? null,
    featureId: PLAN_ACTUAL_FEATURE_ID,
    taskId: PLAN_ACTUAL_TASK_ID,
    configVersion: row.configVersion,
    analysisRunId: row.analysisRunId ?? null,
    createdAt: row.createdAt
  }
}

function mapPair(row: typeof planActualAlignmentPairs.$inferSelect): AlignmentPair {
  return {
    id: row.id,
    sequence: row.sequence,
    plannedItemId: row.plannedItemId ?? null,
    actualOccurrenceId: row.actualOccurrenceId ?? null,
    observation: row.observation as AlignmentPair['observation'],
    confidence: row.confidence,
    evidence: JSON.parse(row.evidenceJson) as AlignmentPairEvidence,
    plannedDurationUs: row.plannedDurationUs ?? null,
    actualDurationUs: row.actualDurationUs ?? null
  }
}

function mapOverride(row: typeof planActualAlignmentOverrides.$inferSelect): AlignmentOverride {
  return {
    id: row.id,
    alignmentVersionId: row.alignmentVersionId,
    kind: row.kind as AlignmentOverrideKind,
    targetPairIds: JSON.parse(row.targetPairIdsJson) as string[],
    remappedPlannedItemId: row.remappedPlannedItemId ?? null,
    remappedActualOccurrenceId: row.remappedActualOccurrenceId ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt
  }
}

function mapConflict(row: typeof planActualAlignmentConflicts.$inferSelect): AlignmentConflict {
  return {
    id: row.id,
    overrideId: row.overrideId,
    kind: row.kind as AlignmentConflict['kind'],
    detail: row.detail,
    createdAt: row.createdAt
  }
}

function normalizeSnapshotItems(items: CapturePlanSnapshotInput['items']): PlanSnapshotItem[] {
  return items.map((item, index) => ({
    id: item.id ?? randomUUID(),
    position: item.position ?? index,
    type: item.type,
    title: item.title,
    linkedResourceId: item.linkedResourceId ?? null,
    linkedResourceKind: item.linkedResourceKind ?? item.type,
    plannedDurationServiceUs: item.plannedDurationServiceUs ?? null
  }))
}

/**
 * Capture an immutable plan snapshot for a service run.
 * Fails if a snapshot already exists (start-time identity must not be overwritten).
 */
export async function capturePlanSnapshot(
  serviceRunId: string,
  snapshot: CapturePlanSnapshotInput
): Promise<PlanSnapshot> {
  const db = getDb()
  const existing = db
    .select()
    .from(servicePlanSnapshots)
    .where(eq(servicePlanSnapshots.serviceRunId, serviceRunId))
    .get()
  if (existing) {
    throw new Error('Plan snapshot already exists for this service run')
  }

  const run = db
    .select({ id: serviceRuns.id })
    .from(serviceRuns)
    .where(eq(serviceRuns.id, serviceRunId))
    .get()
  if (!run) throw new Error('Service run not found')

  const id = randomUUID()
  const now = new Date()
  const items = normalizeSnapshotItems(snapshot.items)

  db.insert(servicePlanSnapshots)
    .values({
      id,
      serviceRunId,
      planId: snapshot.planId ?? null,
      itemsJson: JSON.stringify(items),
      createdAt: now
    })
    .run()

  const row = db.select().from(servicePlanSnapshots).where(eq(servicePlanSnapshots.id, id)).get()
  if (!row) throw new Error('Failed to capture plan snapshot')
  return mapSnapshot(row)
}

export async function getPlanSnapshot(serviceRunId: string): Promise<PlanSnapshot | null> {
  const db = getDb()
  const row = db
    .select()
    .from(servicePlanSnapshots)
    .where(eq(servicePlanSnapshots.serviceRunId, serviceRunId))
    .get()
  return row ? mapSnapshot(row) : null
}

/**
 * Ensure a snapshot row exists for ad-hoc / no-plan runs (empty items).
 * Does not overwrite an existing snapshot.
 */
async function ensurePlanSnapshot(serviceRunId: string): Promise<PlanSnapshot> {
  const existing = await getPlanSnapshot(serviceRunId)
  if (existing) return existing
  return capturePlanSnapshot(serviceRunId, { planId: null, items: [] })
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

/**
 * Derive actual occurrences from FACTUAL resource events when no timeline exists.
 */
function occurrencesFromEvents(events: readonly ServiceEvent[]): ActualOccurrence[] {
  type OpenOcc = {
    kind: PlanSnapshotItemKind
    resourceId: string
    title?: string
    startServiceUs: number
    endServiceUs: number | null
    evidenceEventIds: string[]
  }
  const openByKey = new Map<string, OpenOcc>()
  const closed: OpenOcc[] = []

  const closeKey = (key: string, endUs: number, eventId: string): void => {
    const open = openByKey.get(key)
    if (!open) return
    open.endServiceUs = endUs
    open.evidenceEventIds.push(eventId)
    closed.push(open)
    openByKey.delete(key)
  }

  for (const event of events) {
    if (event.dataLevel !== 'FACTUAL') continue
    const startUs = serviceUsFromEventStartMs(event.startMs)

    if (event.eventType === 'SONG_STARTED') {
      const payload = event.payload as { itemId?: string; title?: string }
      const resourceId = payload.itemId
      if (!resourceId) continue
      const key = `song:${resourceId}`
      openByKey.set(key, {
        kind: 'song',
        resourceId,
        title: payload.title,
        startServiceUs: startUs,
        endServiceUs: null,
        evidenceEventIds: [event.id]
      })
    } else if (event.eventType === 'SONG_ENDED') {
      const payload = event.payload as { itemId?: string }
      const resourceId = payload.itemId
      if (!resourceId) continue
      closeKey(`song:${resourceId}`, startUs, event.id)
    } else if (event.eventType === 'AGENDA_ITEM_DISPLAYED') {
      const payload = event.payload as {
        itemId?: string
        itemType?: string
        title?: string
      }
      if (!payload.itemId) continue
      // Skip song agenda — SONG_* owns song occurrences
      if (payload.itemType === 'song') continue
      const kind = (payload.itemType as PlanSnapshotItemKind) || 'other'
      closed.push({
        kind: kind === 'song' ? 'other' : kind,
        resourceId: payload.itemId,
        title: payload.title,
        startServiceUs: startUs,
        endServiceUs: startUs,
        evidenceEventIds: [event.id]
      })
    } else if (event.eventType === 'SLIDE_DISPLAYED') {
      const payload = event.payload as { slideId?: string; title?: string }
      if (!payload.slideId) continue
      closed.push({
        kind: 'slide',
        resourceId: payload.slideId,
        title: payload.title,
        startServiceUs: startUs,
        endServiceUs: startUs,
        evidenceEventIds: [event.id]
      })
    }
  }

  for (const open of openByKey.values()) {
    closed.push(open)
  }

  const sorted = closed.sort((a, b) => {
    if (a.startServiceUs !== b.startServiceUs) return a.startServiceUs - b.startServiceUs
    return a.resourceId.localeCompare(b.resourceId)
  })

  return sorted.map((occ, index) => {
    const durationServiceUs =
      occ.endServiceUs != null && occ.endServiceUs >= occ.startServiceUs
        ? occ.endServiceUs - occ.startServiceUs
        : null
    return {
      id: occurrenceIdFor(index, occ.kind, occ.resourceId, occ.startServiceUs),
      kind: occ.kind,
      resourceId: occ.resourceId,
      title: occ.title,
      startServiceUs: occ.startServiceUs,
      endServiceUs: occ.endServiceUs,
      durationServiceUs,
      evidenceEventIds: occ.evidenceEventIds
    }
  })
}

function nextVersionNumber(serviceRunId: string): number {
  const db = getDb()
  const row = db
    .select({ maxVersion: planActualAlignmentVersions.version })
    .from(planActualAlignmentVersions)
    .where(eq(planActualAlignmentVersions.serviceRunId, serviceRunId))
    .orderBy(desc(planActualAlignmentVersions.version))
    .get()
  return (row?.maxVersion ?? 0) + 1
}

function listOverridesForRun(serviceRunId: string): AlignmentOverride[] {
  const db = getDb()
  return db
    .select()
    .from(planActualAlignmentOverrides)
    .where(eq(planActualAlignmentOverrides.serviceRunId, serviceRunId))
    .orderBy(asc(planActualAlignmentOverrides.createdAt))
    .all()
    .map(mapOverride)
}

function loadPersistedPairsById(serviceRunId: string): Map<string, AlignmentPair> {
  const db = getDb()
  const versions = db
    .select({ id: planActualAlignmentVersions.id })
    .from(planActualAlignmentVersions)
    .where(eq(planActualAlignmentVersions.serviceRunId, serviceRunId))
    .all()

  const byId = new Map<string, AlignmentPair>()
  for (const version of versions) {
    const pairs = db
      .select()
      .from(planActualAlignmentPairs)
      .where(eq(planActualAlignmentPairs.alignmentVersionId, version.id))
      .all()
      .map(mapPair)
    for (const pair of pairs) {
      byId.set(pair.id, pair)
    }
  }
  return byId
}

/**
 * Remap override target pair ids from prior versions onto freshly aligned pairs
 * by plannedItemId + actualOccurrenceId structural identity.
 */
function remapOverrideTargets(
  overrides: readonly AlignmentOverride[],
  persistedById: ReadonlyMap<string, AlignmentPair>,
  rebuiltPairs: readonly AlignmentPair[]
): AlignmentOverride[] {
  return overrides.map((override) => ({
    ...override,
    targetPairIds: override.targetPairIds.map((targetId) => {
      const anchor = persistedById.get(targetId)
      if (!anchor) return targetId
      const match = rebuiltPairs.find(
        (p) =>
          p.plannedItemId === anchor.plannedItemId &&
          p.actualOccurrenceId === anchor.actualOccurrenceId
      )
      return match?.id ?? targetId
    })
  }))
}

function persistAlignmentVersion(input: {
  serviceRunId: string
  version: number
  planSnapshotId: string
  timelineVersionId: string | null
  analysisRunId: string | null
  pairs: AlignmentPair[]
  conflicts: Omit<AlignmentConflict, 'id' | 'createdAt'>[]
}): PlanActualAlignment {
  const db = getDb()
  const now = new Date()
  const versionId = randomUUID()
  const policy = mergePlanActualPolicy()
  const persistedPairs = input.pairs.map((pair) => ({
    ...pair,
    id: randomUUID()
  }))

  db.transaction((tx) => {
    tx.update(planActualAlignmentVersions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(planActualAlignmentVersions.serviceRunId, input.serviceRunId),
          eq(planActualAlignmentVersions.status, 'CURRENT')
        )
      )
      .run()

    tx.insert(planActualAlignmentVersions)
      .values({
        id: versionId,
        serviceRunId: input.serviceRunId,
        version: input.version,
        planSnapshotId: input.planSnapshotId,
        timelineVersionId: input.timelineVersionId,
        featureId: PLAN_ACTUAL_FEATURE_ID,
        taskId: PLAN_ACTUAL_TASK_ID,
        configVersion: policy.configVersion,
        analysisRunId: input.analysisRunId,
        status: 'CURRENT',
        createdAt: now
      })
      .run()

    persistedPairs.forEach((pair, index) => {
      tx.insert(planActualAlignmentPairs)
        .values({
          id: pair.id,
          alignmentVersionId: versionId,
          sequence: index + 1,
          plannedItemId: pair.plannedItemId,
          actualOccurrenceId: pair.actualOccurrenceId,
          observation: pair.observation,
          confidence: pair.confidence,
          evidenceJson: JSON.stringify(pair.evidence),
          plannedDurationUs: pair.plannedDurationUs,
          actualDurationUs: pair.actualDurationUs
        })
        .run()
    })

    for (const conflict of input.conflicts) {
      tx.insert(planActualAlignmentConflicts)
        .values({
          id: randomUUID(),
          alignmentVersionId: versionId,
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
    .from(planActualAlignmentVersions)
    .where(eq(planActualAlignmentVersions.id, versionId))
    .get()
  if (!row) throw new Error('Failed to persist alignment version')

  return {
    ...mapVersion(row),
    pairs: persistedPairs.map((p, i) => ({ ...p, sequence: i + 1 }))
  }
}

async function startAlignmentAnalysisRun(
  serviceRunId: string,
  pairHint: number,
  regenerate = false
): Promise<string> {
  const analysis = await transcriptRepository.startAnalysisRun({
    serviceRunId,
    featureId: PLAN_ACTUAL_FEATURE_ID,
    taskId: PLAN_ACTUAL_TASK_ID,
    configVersion: PLAN_ACTUAL_CONFIG_VERSION,
    schemaVersion: '1',
    sourceHashes: {
      pairHint: String(pairHint),
      ...(regenerate ? { regenerate: 'true' } : {})
    }
  })
  return analysis.id
}

async function loadOccurrences(serviceRunId: string): Promise<{
  occurrences: ActualOccurrence[]
  timelineVersionId: string | null
}> {
  const timeline = await serviceTimelineRepository.getCurrentTimeline(serviceRunId)
  const events = await loadEventsForRun(serviceRunId)
  const fromEvents = occurrencesFromEvents(events)
  const fromTimeline = timeline ? flattenOccurrencesFromTimelineSegments(timeline.segments) : []

  // Prefer timeline attachments when present, but keep FACTUAL event occurrences
  // (e.g. media/other) that the timeline segmenter does not attach.
  const byKey = new Map<string, ActualOccurrence>()
  for (const occ of [...fromTimeline, ...fromEvents]) {
    const key = `${occ.kind}:${occ.resourceId}:${occ.startServiceUs}`
    if (!byKey.has(key)) byKey.set(key, occ)
  }
  const merged = [...byKey.values()].sort((a, b) => {
    if (a.startServiceUs !== b.startServiceUs) return a.startServiceUs - b.startServiceUs
    return a.resourceId.localeCompare(b.resourceId)
  })
  const occurrences = merged.map((occ, index) => ({
    ...occ,
    id: occurrenceIdFor(index, occ.kind, occ.resourceId, occ.startServiceUs)
  }))

  return {
    occurrences,
    timelineVersionId: timeline?.id ?? null
  }
}

export async function buildAndPersistAlignment(
  serviceRunId: string,
  options: BuildAlignmentOptions = {}
): Promise<BuildAlignmentResult> {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const snapshot = await ensurePlanSnapshot(serviceRunId)
  const { occurrences, timelineVersionId } = await loadOccurrences(serviceRunId)

  let analysisRunId: string | null = null
  if (options.recordAnalysisRun) {
    analysisRunId = await startAlignmentAnalysisRun(
      serviceRunId,
      snapshot.items.length + occurrences.length
    )
  }

  try {
    const pairs = alignPlanToActual({
      planItems: snapshot.items,
      occurrences
    })
    const version = nextVersionNumber(serviceRunId)
    const alignment = persistAlignmentVersion({
      serviceRunId,
      version,
      planSnapshotId: snapshot.id,
      timelineVersionId,
      analysisRunId,
      pairs,
      conflicts: []
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    return { alignment, conflicts: [] }
  } catch (err) {
    if (analysisRunId) {
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, 'FAILED', String(err))
        .catch(() => undefined)
    }
    throw err
  }
}

export async function getCurrentAlignment(
  serviceRunId: string
): Promise<PlanActualAlignment | null> {
  const db = getDb()
  const version = db
    .select()
    .from(planActualAlignmentVersions)
    .where(
      and(
        eq(planActualAlignmentVersions.serviceRunId, serviceRunId),
        eq(planActualAlignmentVersions.status, 'CURRENT')
      )
    )
    .orderBy(desc(planActualAlignmentVersions.version))
    .get()
  if (!version) return null

  const pairs = db
    .select()
    .from(planActualAlignmentPairs)
    .where(eq(planActualAlignmentPairs.alignmentVersionId, version.id))
    .orderBy(asc(planActualAlignmentPairs.sequence))
    .all()
    .map(mapPair)

  return {
    ...mapVersion(version),
    pairs
  }
}

export async function getCurrentAlignmentVersion(
  serviceRunId: string
): Promise<PlanActualAlignmentVersion | null> {
  const alignment = await getCurrentAlignment(serviceRunId)
  if (!alignment) return null
  const { pairs, ...version } = alignment
  void pairs
  return version
}

export async function listAlignmentPairs(
  alignmentVersionId: string,
  options?: ListAlignmentPairsOptions
): Promise<AlignmentPair[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(planActualAlignmentPairs)
    .where(eq(planActualAlignmentPairs.alignmentVersionId, alignmentVersionId))
    .orderBy(asc(planActualAlignmentPairs.sequence))
    .all()

  let filtered = rows
  if (options?.afterSequence !== undefined) {
    filtered = filtered.filter((row) => row.sequence > options.afterSequence!)
  }
  if (options?.limit !== undefined) {
    filtered = filtered.slice(0, options.limit)
  }
  return filtered.map(mapPair)
}

export async function getAlignmentSummary(
  serviceRunId: string
): Promise<PlanActualAlignmentSummary | null> {
  const alignment = await getCurrentAlignment(serviceRunId)
  if (!alignment) return null

  const overrides = listOverridesForRun(serviceRunId)
  const conflicts = await listAlignmentConflicts(alignment.id)
  const snapshot = await getPlanSnapshot(serviceRunId)

  const counts = {
    matchedCount: 0,
    skippedCount: 0,
    repeatedCount: 0,
    addedCount: 0,
    reorderedCount: 0,
    shorterCount: 0,
    longerCount: 0,
    unresolvedCount: 0
  }

  for (const pair of alignment.pairs) {
    switch (pair.observation) {
      case 'MATCHED':
        counts.matchedCount += 1
        break
      case 'SKIPPED':
        counts.skippedCount += 1
        break
      case 'REPEATED':
        counts.repeatedCount += 1
        break
      case 'ADDED':
        counts.addedCount += 1
        break
      case 'REORDERED':
        counts.reorderedCount += 1
        break
      case 'SHORTER':
        counts.shorterCount += 1
        break
      case 'LONGER':
        counts.longerCount += 1
        break
      case 'UNRESOLVED':
        counts.unresolvedCount += 1
        break
    }
  }

  const actualOccurrenceCount = new Set(
    alignment.pairs.map((p) => p.actualOccurrenceId).filter((id): id is string => id != null)
  ).size

  return {
    alignmentVersionId: alignment.id,
    serviceRunId: alignment.serviceRunId,
    version: alignment.version,
    pairCount: alignment.pairs.length,
    ...counts,
    overrideCount: overrides.length,
    conflictCount: conflicts.length,
    planItemCount: snapshot?.items.length ?? 0,
    actualOccurrenceCount
  }
}

export async function listAlignmentOverrides(serviceRunId: string): Promise<AlignmentOverride[]> {
  return listOverridesForRun(serviceRunId)
}

export async function appendAlignmentOverride(
  serviceRunId: string,
  input: AppendAlignmentOverrideRepoInput
): Promise<AlignmentOverride> {
  const current = await getCurrentAlignment(serviceRunId)
  if (!current) throw new Error('No current alignment to attach override')

  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  db.insert(planActualAlignmentOverrides)
    .values({
      id,
      serviceRunId,
      alignmentVersionId: current.id,
      kind: input.kind,
      targetPairIdsJson: JSON.stringify(input.targetPairIds),
      remappedPlannedItemId: input.remappedPlannedItemId ?? null,
      remappedActualOccurrenceId: input.remappedActualOccurrenceId ?? null,
      note: input.note ?? null,
      createdAt: now
    })
    .run()

  const row = db
    .select()
    .from(planActualAlignmentOverrides)
    .where(eq(planActualAlignmentOverrides.id, id))
    .get()
  if (!row) throw new Error('Failed to append alignment override')
  return mapOverride(row)
}

export async function regenerateAlignment(
  serviceRunId: string,
  options: BuildAlignmentOptions = {}
): Promise<BuildAlignmentResult> {
  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const snapshot = await ensurePlanSnapshot(serviceRunId)
  const { occurrences, timelineVersionId } = await loadOccurrences(serviceRunId)

  let analysisRunId: string | null = null
  if (options.recordAnalysisRun) {
    analysisRunId = await startAlignmentAnalysisRun(
      serviceRunId,
      snapshot.items.length + occurrences.length,
      true
    )
  }

  try {
    const basePairs = alignPlanToActual({
      planItems: snapshot.items,
      occurrences
    })
    const overrides = listOverridesForRun(serviceRunId)
    const persistedById = loadPersistedPairsById(serviceRunId)
    const remapped = remapOverrideTargets(overrides, persistedById, basePairs)
    const { pairs, conflicts } = reapplyAlignmentOverrides(basePairs, remapped)
    const version = nextVersionNumber(serviceRunId)
    const alignment = persistAlignmentVersion({
      serviceRunId,
      version,
      planSnapshotId: snapshot.id,
      timelineVersionId,
      analysisRunId,
      pairs,
      conflicts
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    const storedConflicts = db
      .select()
      .from(planActualAlignmentConflicts)
      .where(eq(planActualAlignmentConflicts.alignmentVersionId, alignment.id))
      .all()
      .map(mapConflict)

    return { alignment, conflicts: storedConflicts }
  } catch (err) {
    if (analysisRunId) {
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, 'FAILED', String(err))
        .catch(() => undefined)
    }
    throw err
  }
}

export async function listAlignmentConflicts(
  alignmentVersionId: string
): Promise<AlignmentConflict[]> {
  const db = getDb()
  return db
    .select()
    .from(planActualAlignmentConflicts)
    .where(eq(planActualAlignmentConflicts.alignmentVersionId, alignmentVersionId))
    .orderBy(asc(planActualAlignmentConflicts.createdAt))
    .all()
    .map(mapConflict)
}
