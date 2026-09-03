import { randomUUID } from 'crypto'
import { and, asc, desc, eq } from 'drizzle-orm'
import { getDb } from '../db'
import {
  topicConflicts,
  topicDetectionVersions,
  topicOccurrences,
  topicOverrides,
  serviceRuns
} from '../schema'
import {
  buildTopicWindows,
  collectSpokenTeachingIntervals,
  detectTopicOccurrences,
  mergeTopicPolicy,
  reapplyTopicOverrides,
  TOPIC_CONFIG_VERSION,
  TOPIC_FEATURE_ID,
  TOPIC_TASK_ID,
  TOPIC_UNCLASSIFIED,
  type BuildTopicsResult,
  type ListTopicOccurrencesOptions,
  type ScriptureTopicOccurrence,
  type TopicConflict,
  type TopicDetectionResult,
  type TopicDetectionSummary,
  type TopicDetectionVersion,
  type TopicEvidence,
  type TopicOccurrence,
  type TopicOverride,
  type TopicOverrideKind,
  type TopicTaxonomyId
} from '../../shared/serviceUnderstanding/topic'
import * as serviceEventRepository from './serviceEventRepository'
import * as serviceTimelineRepository from './serviceTimelineRepository'
import * as transcriptRepository from './transcriptRepository'
import type { ServiceEvent } from '../../shared/serviceEvents'
import { serviceUsFromEventStartMs } from '../../shared/serviceUnderstanding/timeline'

export interface BuildTopicsOptions {
  /** When true, start/complete an analysis_runs envelope (caller gates on retention). */
  recordAnalysisRun?: boolean
  signal?: AbortSignal
  /**
   * Optional embedding resolver for window texts (main host injects ModelManager).
   * On failure/null, detector runs keyword/repetition path only.
   */
  resolveVectors?: (
    texts: string[],
    signal?: AbortSignal
  ) => Promise<Array<Float32Array | number[]> | null>
}

export interface AppendTopicOverrideRepoInput {
  kind: TopicOverrideKind
  targetOccurrenceIds: string[]
  relabelTaxonomyId?: TopicTaxonomyId | null
  splitAtServiceUs?: number | null
  note?: string | null
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Topic detection cancelled')
    err.name = 'AbortError'
    throw err
  }
}

/** Keep tip segments only (drop those superseded by a later correction). */
function tipTranscriptSegments<T extends { id: string; supersedesSegmentId: string | null }>(
  segments: readonly T[]
): T[] {
  const superseded = new Set<string>()
  for (const segment of segments) {
    if (segment.supersedesSegmentId) superseded.add(segment.supersedesSegmentId)
  }
  return segments.filter((segment) => !superseded.has(segment.id))
}

function mapVersion(row: typeof topicDetectionVersions.$inferSelect): TopicDetectionVersion {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    version: row.version,
    featureId: TOPIC_FEATURE_ID,
    taskId: TOPIC_TASK_ID,
    configVersion: row.configVersion,
    analysisRunId: row.analysisRunId ?? null,
    createdAt: row.createdAt
  }
}

function mapOccurrence(row: typeof topicOccurrences.$inferSelect): TopicOccurrence {
  return {
    id: row.id,
    sequence: row.sequence,
    taxonomyId: row.taxonomyId as TopicTaxonomyId,
    startServiceUs: row.startServiceUs,
    endServiceUs: row.endServiceUs,
    confidence: row.confidence,
    evidence: JSON.parse(row.evidenceJson) as TopicEvidence,
    relatedOccurrenceIds: JSON.parse(row.relatedIdsJson) as string[],
    configVersion: row.configVersion
  }
}

function mapOverride(row: typeof topicOverrides.$inferSelect): TopicOverride {
  return {
    id: row.id,
    topicVersionId: row.topicVersionId,
    kind: row.kind as TopicOverrideKind,
    targetOccurrenceIds: JSON.parse(row.targetOccurrenceIdsJson) as string[],
    relabelTaxonomyId: (row.relabelTaxonomyId as TopicTaxonomyId | null) ?? null,
    splitAtServiceUs: row.splitAtServiceUs ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt
  }
}

function mapConflict(row: typeof topicConflicts.$inferSelect): TopicConflict {
  return {
    id: row.id,
    overrideId: row.overrideId,
    kind: row.kind as TopicConflict['kind'],
    detail: row.detail,
    createdAt: row.createdAt
  }
}

function nextVersionNumber(serviceRunId: string): number {
  const db = getDb()
  const row = db
    .select({ maxVersion: topicDetectionVersions.version })
    .from(topicDetectionVersions)
    .where(eq(topicDetectionVersions.serviceRunId, serviceRunId))
    .orderBy(desc(topicDetectionVersions.version))
    .get()
  return (row?.maxVersion ?? 0) + 1
}

function listOverridesForRun(serviceRunId: string): TopicOverride[] {
  const db = getDb()
  return db
    .select()
    .from(topicOverrides)
    .where(eq(topicOverrides.serviceRunId, serviceRunId))
    .orderBy(asc(topicOverrides.createdAt))
    .all()
    .map(mapOverride)
}

function loadPersistedOccurrencesById(serviceRunId: string): Map<string, TopicOccurrence> {
  const db = getDb()
  const versions = db
    .select({ id: topicDetectionVersions.id })
    .from(topicDetectionVersions)
    .where(eq(topicDetectionVersions.serviceRunId, serviceRunId))
    .all()

  const byId = new Map<string, TopicOccurrence>()
  for (const version of versions) {
    const rows = db
      .select()
      .from(topicOccurrences)
      .where(eq(topicOccurrences.versionId, version.id))
      .all()
      .map(mapOccurrence)
    for (const occurrence of rows) {
      byId.set(occurrence.id, occurrence)
    }
  }
  return byId
}

/**
 * Remap override targets from prior versions onto freshly detected occurrences
 * by taxonomy + start/end structural identity.
 */
function remapOverrideTargets(
  overrides: readonly TopicOverride[],
  persistedById: ReadonlyMap<string, TopicOccurrence>,
  rebuilt: readonly TopicOccurrence[]
): TopicOverride[] {
  return overrides.map((override) => ({
    ...override,
    targetOccurrenceIds: override.targetOccurrenceIds.map((targetId) => {
      const anchor = persistedById.get(targetId)
      if (!anchor) return targetId
      const match = rebuilt.find(
        (o) =>
          o.taxonomyId === anchor.taxonomyId &&
          o.startServiceUs === anchor.startServiceUs &&
          o.endServiceUs === anchor.endServiceUs
      )
      return match?.id ?? targetId
    })
  }))
}

function scripturesFromTimelineLinkedResources(
  segments: Awaited<ReturnType<typeof serviceTimelineRepository.getCurrentTimeline>> extends infer T
    ? T extends { segments: infer S }
      ? S
      : never
    : never
): ScriptureTopicOccurrence[] {
  const out: ScriptureTopicOccurrence[] = []
  let index = 0
  for (const segment of segments as Array<{
    linkedResources: Array<{
      kind: string
      resourceId: string
      title?: string
      startServiceUs: number
      endServiceUs: number | null
    }>
  }>) {
    for (const resource of segment.linkedResources) {
      if (resource.kind !== 'scripture') continue
      index += 1
      out.push({
        id: `scripture-${index}-${resource.resourceId}-${resource.startServiceUs}`,
        resourceId: resource.resourceId,
        title: resource.title,
        startServiceUs: resource.startServiceUs,
        endServiceUs: resource.endServiceUs
      })
    }
  }
  return out
}

function scripturesFromEvents(events: readonly ServiceEvent[]): ScriptureTopicOccurrence[] {
  const out: ScriptureTopicOccurrence[] = []
  let index = 0
  for (const event of events) {
    if (event.dataLevel !== 'FACTUAL') continue
    if (event.eventType !== 'AGENDA_ITEM_DISPLAYED') continue
    const payload = event.payload as { itemId?: string; itemType?: string; title?: string }
    if (payload.itemType !== 'scripture' || !payload.itemId) continue
    const startUs = serviceUsFromEventStartMs(event.startMs)
    index += 1
    out.push({
      id: `scripture-ev-${index}-${payload.itemId}-${startUs}`,
      resourceId: payload.itemId,
      title: payload.title,
      startServiceUs: startUs,
      endServiceUs: startUs
    })
  }
  return out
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

function persistTopicVersion(input: {
  serviceRunId: string
  version: number
  analysisRunId: string | null
  occurrences: TopicOccurrence[]
  conflicts: Omit<TopicConflict, 'id' | 'createdAt'>[]
}): TopicDetectionResult {
  const db = getDb()
  const now = new Date()
  const versionId = randomUUID()
  const policy = mergeTopicPolicy()
  const persisted = input.occurrences.map((occurrence) => ({
    ...occurrence,
    id: randomUUID()
  }))

  // Remap relatedOccurrenceIds from ephemeral detector ids → persisted ids by sequence
  const byOldId = new Map(input.occurrences.map((o, i) => [o.id, persisted[i]!.id]))
  for (const occurrence of persisted) {
    occurrence.relatedOccurrenceIds = occurrence.relatedOccurrenceIds
      .map((id) => byOldId.get(id) ?? id)
      .filter((id) => persisted.some((p) => p.id === id))
  }

  db.transaction((tx) => {
    tx.update(topicDetectionVersions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(topicDetectionVersions.serviceRunId, input.serviceRunId),
          eq(topicDetectionVersions.status, 'CURRENT')
        )
      )
      .run()

    tx.insert(topicDetectionVersions)
      .values({
        id: versionId,
        serviceRunId: input.serviceRunId,
        version: input.version,
        featureId: TOPIC_FEATURE_ID,
        taskId: TOPIC_TASK_ID,
        configVersion: policy.configVersion,
        analysisRunId: input.analysisRunId,
        status: 'CURRENT',
        createdAt: now
      })
      .run()

    persisted.forEach((occurrence, index) => {
      tx.insert(topicOccurrences)
        .values({
          id: occurrence.id,
          versionId,
          sequence: index + 1,
          taxonomyId: occurrence.taxonomyId,
          startServiceUs: occurrence.startServiceUs,
          endServiceUs: occurrence.endServiceUs,
          confidence: occurrence.confidence,
          evidenceJson: JSON.stringify(occurrence.evidence),
          relatedIdsJson: JSON.stringify(occurrence.relatedOccurrenceIds),
          configVersion: occurrence.configVersion || TOPIC_CONFIG_VERSION
        })
        .run()
    })

    for (const conflict of input.conflicts) {
      tx.insert(topicConflicts)
        .values({
          id: randomUUID(),
          topicVersionId: versionId,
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
    .from(topicDetectionVersions)
    .where(eq(topicDetectionVersions.id, versionId))
    .get()
  if (!row) throw new Error('Failed to persist topic detection version')

  return {
    ...mapVersion(row),
    occurrences: persisted.map((o, i) => ({ ...o, sequence: i + 1 }))
  }
}

async function startTopicAnalysisRun(
  serviceRunId: string,
  occurrenceHint: number,
  regenerate = false
): Promise<string> {
  const analysis = await transcriptRepository.startAnalysisRun({
    serviceRunId,
    featureId: TOPIC_FEATURE_ID,
    taskId: TOPIC_TASK_ID,
    configVersion: TOPIC_CONFIG_VERSION,
    schemaVersion: '1',
    sourceHashes: {
      occurrenceHint: String(occurrenceHint),
      ...(regenerate ? { regenerate: 'true' } : {})
    }
  })
  return analysis.id
}

export async function buildAndPersistTopics(
  serviceRunId: string,
  options: BuildTopicsOptions = {}
): Promise<BuildTopicsResult> {
  throwIfAborted(options.signal)

  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const timeline = await serviceTimelineRepository.getCurrentTimeline(serviceRunId)
  const phaseSegments = timeline?.segments ?? []

  const session = await transcriptRepository.getSessionForRun(serviceRunId)
  let transcriptSegments =
    session != null ? await transcriptRepository.listSegments(session.id) : []
  transcriptSegments = tipTranscriptSegments(transcriptSegments)

  throwIfAborted(options.signal)

  const events = await loadEventsForRun(serviceRunId)
  const scriptures = [
    ...(timeline ? scripturesFromTimelineLinkedResources(timeline.segments) : []),
    ...scripturesFromEvents(events)
  ]
  // Dedupe scripture by resource+start
  const scriptureByKey = new Map<string, ScriptureTopicOccurrence>()
  for (const s of scriptures) {
    const key = `${s.resourceId}:${s.startServiceUs}`
    if (!scriptureByKey.has(key)) scriptureByKey.set(key, s)
  }
  const uniqueScriptures = [...scriptureByKey.values()]

  const policy = mergeTopicPolicy()
  const intervals = collectSpokenTeachingIntervals(phaseSegments, policy.spokenTeachingPhases)
  const windows = buildTopicWindows(intervals, transcriptSegments, policy)

  let vectorsByWindowIndex: Array<Float32Array | number[]> | undefined
  if (options.resolveVectors && windows.length > 0) {
    try {
      throwIfAborted(options.signal)
      const resolved = await options.resolveVectors(
        windows.map((w) => w.text),
        options.signal
      )
      if (resolved && resolved.length === windows.length) {
        vectorsByWindowIndex = resolved
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err
      // Embedding unavailable — continue with keyword/repetition path
      vectorsByWindowIndex = undefined
    }
  }

  throwIfAborted(options.signal)

  let analysisRunId: string | null = null
  if (options.recordAnalysisRun) {
    analysisRunId = await startTopicAnalysisRun(serviceRunId, windows.length)
  }

  try {
    const occurrences = detectTopicOccurrences({
      phaseSegments,
      transcriptSegments,
      scriptureOccurrences: uniqueScriptures,
      vectorsByWindowIndex,
      policy
    })

    throwIfAborted(options.signal)

    const version = nextVersionNumber(serviceRunId)
    const detection = persistTopicVersion({
      serviceRunId,
      version,
      analysisRunId,
      occurrences,
      conflicts: []
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    return { detection, conflicts: [] }
  } catch (err) {
    if (analysisRunId) {
      const status = err instanceof Error && err.name === 'AbortError' ? 'CANCELLED' : 'FAILED'
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, status, String(err))
        .catch(() => undefined)
    }
    throw err
  }
}

export async function getCurrentTopicDetection(
  serviceRunId: string
): Promise<TopicDetectionResult | null> {
  const db = getDb()
  const version = db
    .select()
    .from(topicDetectionVersions)
    .where(
      and(
        eq(topicDetectionVersions.serviceRunId, serviceRunId),
        eq(topicDetectionVersions.status, 'CURRENT')
      )
    )
    .orderBy(desc(topicDetectionVersions.version))
    .get()
  if (!version) return null

  const occurrences = db
    .select()
    .from(topicOccurrences)
    .where(eq(topicOccurrences.versionId, version.id))
    .orderBy(asc(topicOccurrences.sequence))
    .all()
    .map(mapOccurrence)

  return {
    ...mapVersion(version),
    occurrences
  }
}

export async function getCurrentTopicDetectionVersion(
  serviceRunId: string
): Promise<TopicDetectionVersion | null> {
  const detection = await getCurrentTopicDetection(serviceRunId)
  if (!detection) return null
  const { occurrences, ...version } = detection
  void occurrences
  return version
}

export async function listTopicOccurrences(
  topicVersionId: string,
  options?: ListTopicOccurrencesOptions
): Promise<TopicOccurrence[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(topicOccurrences)
    .where(eq(topicOccurrences.versionId, topicVersionId))
    .orderBy(asc(topicOccurrences.sequence))
    .all()

  let filtered = rows
  if (options?.afterSequence !== undefined) {
    filtered = filtered.filter((row) => row.sequence > options.afterSequence!)
  }
  if (options?.limit !== undefined) {
    filtered = filtered.slice(0, options.limit)
  }
  return filtered.map(mapOccurrence)
}

export async function listTopicOverrides(serviceRunId: string): Promise<TopicOverride[]> {
  return listOverridesForRun(serviceRunId)
}

export async function listTopicConflicts(topicVersionId: string): Promise<TopicConflict[]> {
  const db = getDb()
  return db
    .select()
    .from(topicConflicts)
    .where(eq(topicConflicts.topicVersionId, topicVersionId))
    .orderBy(asc(topicConflicts.createdAt))
    .all()
    .map(mapConflict)
}

export async function getTopicSummary(serviceRunId: string): Promise<TopicDetectionSummary | null> {
  const detection = await getCurrentTopicDetection(serviceRunId)
  if (!detection) return null

  const overrides = listOverridesForRun(serviceRunId)
  const conflicts = await listTopicConflicts(detection.id)

  let classifiedCount = 0
  let unclassifiedCount = 0
  for (const occurrence of detection.occurrences) {
    if (occurrence.taxonomyId === TOPIC_UNCLASSIFIED) unclassifiedCount += 1
    else classifiedCount += 1
  }

  return {
    topicVersionId: detection.id,
    serviceRunId,
    version: detection.version,
    occurrenceCount: detection.occurrences.length,
    classifiedCount,
    unclassifiedCount,
    overrideCount: overrides.length,
    conflictCount: conflicts.length
  }
}

export async function appendTopicOverride(
  serviceRunId: string,
  input: AppendTopicOverrideRepoInput
): Promise<TopicOverride> {
  const current = await getCurrentTopicDetection(serviceRunId)
  if (!current) throw new Error('No current topic detection for this service run')

  const db = getDb()
  const id = randomUUID()
  const now = new Date()
  db.insert(topicOverrides)
    .values({
      id,
      serviceRunId,
      topicVersionId: current.id,
      kind: input.kind,
      targetOccurrenceIdsJson: JSON.stringify(input.targetOccurrenceIds),
      relabelTaxonomyId: input.relabelTaxonomyId ?? null,
      splitAtServiceUs: input.splitAtServiceUs ?? null,
      note: input.note ?? null,
      createdAt: now
    })
    .run()

  const row = db.select().from(topicOverrides).where(eq(topicOverrides.id, id)).get()
  if (!row) throw new Error('Failed to append topic override')
  return mapOverride(row)
}

export async function regenerateTopics(
  serviceRunId: string,
  options: BuildTopicsOptions = {}
): Promise<BuildTopicsResult> {
  throwIfAborted(options.signal)

  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const timeline = await serviceTimelineRepository.getCurrentTimeline(serviceRunId)
  const phaseSegments = timeline?.segments ?? []

  const session = await transcriptRepository.getSessionForRun(serviceRunId)
  let transcriptSegments =
    session != null ? await transcriptRepository.listSegments(session.id) : []
  transcriptSegments = tipTranscriptSegments(transcriptSegments)

  const events = await loadEventsForRun(serviceRunId)
  const scriptures = [
    ...(timeline ? scripturesFromTimelineLinkedResources(timeline.segments) : []),
    ...scripturesFromEvents(events)
  ]
  const scriptureByKey = new Map<string, ScriptureTopicOccurrence>()
  for (const s of scriptures) {
    const key = `${s.resourceId}:${s.startServiceUs}`
    if (!scriptureByKey.has(key)) scriptureByKey.set(key, s)
  }
  const uniqueScriptures = [...scriptureByKey.values()]

  const policy = mergeTopicPolicy()
  const intervals = collectSpokenTeachingIntervals(phaseSegments, policy.spokenTeachingPhases)
  const windows = buildTopicWindows(intervals, transcriptSegments, policy)

  let vectorsByWindowIndex: Array<Float32Array | number[]> | undefined
  if (options.resolveVectors && windows.length > 0) {
    try {
      throwIfAborted(options.signal)
      const resolved = await options.resolveVectors(
        windows.map((w) => w.text),
        options.signal
      )
      if (resolved && resolved.length === windows.length) {
        vectorsByWindowIndex = resolved
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err
      vectorsByWindowIndex = undefined
    }
  }

  let analysisRunId: string | null = null
  if (options.recordAnalysisRun) {
    analysisRunId = await startTopicAnalysisRun(serviceRunId, windows.length, true)
  }

  try {
    const baseOccurrences = detectTopicOccurrences({
      phaseSegments,
      transcriptSegments,
      scriptureOccurrences: uniqueScriptures,
      vectorsByWindowIndex,
      policy
    })

    const overrides = listOverridesForRun(serviceRunId)
    const persistedById = loadPersistedOccurrencesById(serviceRunId)
    const remapped = remapOverrideTargets(overrides, persistedById, baseOccurrences)
    const { occurrences, conflicts } = reapplyTopicOverrides(baseOccurrences, remapped, policy)

    throwIfAborted(options.signal)

    const version = nextVersionNumber(serviceRunId)
    const detection = persistTopicVersion({
      serviceRunId,
      version,
      analysisRunId,
      occurrences,
      conflicts
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    const conflictRows = await listTopicConflicts(detection.id)
    return { detection, conflicts: conflictRows }
  } catch (err) {
    if (analysisRunId) {
      const status = err instanceof Error && err.name === 'AbortError' ? 'CANCELLED' : 'FAILED'
      await transcriptRepository
        .completeAnalysisRun(analysisRunId, status, String(err))
        .catch(() => undefined)
    }
    throw err
  }
}
