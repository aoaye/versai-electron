import { randomUUID } from 'crypto'
import { and, asc, desc, eq } from 'drizzle-orm'
import { getDb } from '../db'
import {
  serviceFactConflicts,
  serviceFactOccurrences,
  serviceFactOverrides,
  serviceFactVersions,
  serviceRuns
} from '../schema'
import {
  extractFactOccurrences,
  mergeFactPolicy,
  reapplyFactOverrides,
  FACTS_CONFIG_VERSION,
  FACTS_FEATURE_ID,
  FACTS_TASK_ID,
  type BuildFactsResult,
  type FactConflict,
  type FactEvidence,
  type FactExtractionResult,
  type FactExtractionSummary,
  type FactOccurrence,
  type FactOccurrenceKind,
  type FactOccurrencePayload,
  type FactOverride,
  type FactOverrideKind,
  type FactSource,
  type FactStatus,
  type FactVersion,
  type ListFactOccurrencesOptions
} from '../../shared/serviceUnderstanding/facts'
import * as serviceEventRepository from './serviceEventRepository'
import * as serviceTimelineRepository from './serviceTimelineRepository'
import * as transcriptRepository from './transcriptRepository'
import type { ServiceEvent } from '../../shared/serviceEvents'
import type { FactParseReference } from '../../shared/serviceUnderstanding/facts'

export interface BuildFactsOptions {
  /** When true, start/complete an analysis_runs envelope (caller gates on retention). */
  recordAnalysisRun?: boolean
  signal?: AbortSignal
  /**
   * Injected scripture reference parser (main host uses parseScriptureReferenceQuery).
   * Keeps the repository free of main-process imports.
   */
  parseReference?: FactParseReference
}

export interface AppendFactOverrideRepoInput {
  kind: FactOverrideKind
  targetOccurrenceIds: string[]
  editLabel?: string | null
  note?: string | null
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Fact extraction cancelled')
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

function mapVersion(row: typeof serviceFactVersions.$inferSelect): FactVersion {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    version: row.version,
    featureId: FACTS_FEATURE_ID,
    taskId: FACTS_TASK_ID,
    configVersion: row.configVersion,
    analysisRunId: row.analysisRunId ?? null,
    createdAt: row.createdAt
  }
}

function mapOccurrence(row: typeof serviceFactOccurrences.$inferSelect): FactOccurrence {
  return {
    id: row.id,
    sequence: row.sequence,
    kind: row.kind as FactOccurrenceKind,
    status: row.status as FactStatus,
    source: row.source as FactSource,
    startServiceUs: row.startServiceUs,
    endServiceUs: row.endServiceUs,
    confidence: row.confidence,
    payload: JSON.parse(row.payloadJson) as FactOccurrencePayload,
    evidence: JSON.parse(row.evidenceJson) as FactEvidence,
    configVersion: row.configVersion
  }
}

function mapOverride(row: typeof serviceFactOverrides.$inferSelect): FactOverride {
  return {
    id: row.id,
    factVersionId: row.factVersionId,
    kind: row.kind as FactOverrideKind,
    targetOccurrenceIds: JSON.parse(row.targetOccurrenceIdsJson) as string[],
    editLabel: row.editLabel ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt
  }
}

function mapConflict(row: typeof serviceFactConflicts.$inferSelect): FactConflict {
  return {
    id: row.id,
    overrideId: row.overrideId,
    kind: row.kind as FactConflict['kind'],
    detail: row.detail,
    createdAt: row.createdAt
  }
}

function nextVersionNumber(serviceRunId: string): number {
  const db = getDb()
  const row = db
    .select({ maxVersion: serviceFactVersions.version })
    .from(serviceFactVersions)
    .where(eq(serviceFactVersions.serviceRunId, serviceRunId))
    .orderBy(desc(serviceFactVersions.version))
    .get()
  return (row?.maxVersion ?? 0) + 1
}

function listOverridesForRun(serviceRunId: string): FactOverride[] {
  const db = getDb()
  return db
    .select()
    .from(serviceFactOverrides)
    .where(eq(serviceFactOverrides.serviceRunId, serviceRunId))
    .orderBy(asc(serviceFactOverrides.createdAt))
    .all()
    .map(mapOverride)
}

function loadPersistedOccurrencesById(serviceRunId: string): Map<string, FactOccurrence> {
  const db = getDb()
  const versions = db
    .select({ id: serviceFactVersions.id })
    .from(serviceFactVersions)
    .where(eq(serviceFactVersions.serviceRunId, serviceRunId))
    .all()

  const byId = new Map<string, FactOccurrence>()
  for (const version of versions) {
    const rows = db
      .select()
      .from(serviceFactOccurrences)
      .where(eq(serviceFactOccurrences.versionId, version.id))
      .all()
      .map(mapOccurrence)
    for (const occurrence of rows) {
      byId.set(occurrence.id, occurrence)
    }
  }
  return byId
}

/**
 * Remap override targets from prior versions onto freshly extracted occurrences
 * by kind + start/end + resource/quote structural identity.
 */
function remapOverrideTargets(
  overrides: readonly FactOverride[],
  persistedById: ReadonlyMap<string, FactOccurrence>,
  rebuilt: readonly FactOccurrence[]
): FactOverride[] {
  return overrides.map((override) => ({
    ...override,
    targetOccurrenceIds: override.targetOccurrenceIds.map((targetId) => {
      const anchor = persistedById.get(targetId)
      if (!anchor) return targetId
      const match = rebuilt.find(
        (o) =>
          o.kind === anchor.kind &&
          o.startServiceUs === anchor.startServiceUs &&
          o.endServiceUs === anchor.endServiceUs &&
          o.payload.resourceId === anchor.payload.resourceId &&
          o.payload.quoteText === anchor.payload.quoteText &&
          o.payload.label === anchor.payload.label
      )
      return match?.id ?? targetId
    })
  }))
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

function persistFactVersion(input: {
  serviceRunId: string
  version: number
  analysisRunId: string | null
  occurrences: FactOccurrence[]
  conflicts: Omit<FactConflict, 'id' | 'createdAt'>[]
}): FactExtractionResult {
  const db = getDb()
  const now = new Date()
  const versionId = randomUUID()
  const policy = mergeFactPolicy()
  const persisted = input.occurrences.map((occurrence) => ({
    ...occurrence,
    id: randomUUID()
  }))

  db.transaction((tx) => {
    tx.update(serviceFactVersions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(serviceFactVersions.serviceRunId, input.serviceRunId),
          eq(serviceFactVersions.status, 'CURRENT')
        )
      )
      .run()

    tx.insert(serviceFactVersions)
      .values({
        id: versionId,
        serviceRunId: input.serviceRunId,
        version: input.version,
        featureId: FACTS_FEATURE_ID,
        taskId: FACTS_TASK_ID,
        configVersion: policy.configVersion,
        analysisRunId: input.analysisRunId,
        status: 'CURRENT',
        createdAt: now
      })
      .run()

    persisted.forEach((occurrence, index) => {
      tx.insert(serviceFactOccurrences)
        .values({
          id: occurrence.id,
          versionId,
          sequence: index + 1,
          kind: occurrence.kind,
          status: occurrence.status,
          source: occurrence.source,
          startServiceUs: occurrence.startServiceUs,
          endServiceUs: occurrence.endServiceUs,
          confidence: occurrence.confidence,
          payloadJson: JSON.stringify(occurrence.payload),
          evidenceJson: JSON.stringify(occurrence.evidence),
          configVersion: occurrence.configVersion || FACTS_CONFIG_VERSION
        })
        .run()
    })

    for (const conflict of input.conflicts) {
      tx.insert(serviceFactConflicts)
        .values({
          id: randomUUID(),
          factVersionId: versionId,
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
    .from(serviceFactVersions)
    .where(eq(serviceFactVersions.id, versionId))
    .get()
  if (!row) throw new Error('Failed to persist service fact version')

  return {
    ...mapVersion(row),
    occurrences: persisted.map((o, i) => ({ ...o, sequence: i + 1 }))
  }
}

async function startFactAnalysisRun(
  serviceRunId: string,
  occurrenceHint: number,
  regenerate = false
): Promise<string> {
  const analysis = await transcriptRepository.startAnalysisRun({
    serviceRunId,
    featureId: FACTS_FEATURE_ID,
    taskId: FACTS_TASK_ID,
    configVersion: FACTS_CONFIG_VERSION,
    schemaVersion: '1',
    sourceHashes: {
      occurrenceHint: String(occurrenceHint),
      ...(regenerate ? { regenerate: 'true' } : {})
    }
  })
  return analysis.id
}

async function loadExtractionInputs(serviceRunId: string): Promise<{
  timelineSegments: NonNullable<
    Awaited<ReturnType<typeof serviceTimelineRepository.getCurrentTimeline>>
  >['segments']
  tipSegments: Awaited<ReturnType<typeof transcriptRepository.listSegments>>
  events: ServiceEvent[]
}> {
  const timeline = await serviceTimelineRepository.getCurrentTimeline(serviceRunId)
  const timelineSegments = timeline?.segments ?? []

  const session = await transcriptRepository.getSessionForRun(serviceRunId)
  let transcriptSegments =
    session != null ? await transcriptRepository.listSegments(session.id) : []
  transcriptSegments = tipTranscriptSegments(transcriptSegments)

  const events = await loadEventsForRun(serviceRunId)
  return { timelineSegments, tipSegments: transcriptSegments, events }
}

export async function buildAndPersistFacts(
  serviceRunId: string,
  options: BuildFactsOptions = {}
): Promise<BuildFactsResult> {
  throwIfAborted(options.signal)

  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const { timelineSegments, tipSegments, events } = await loadExtractionInputs(serviceRunId)
  throwIfAborted(options.signal)

  let analysisRunId: string | null = null
  if (options.recordAnalysisRun) {
    analysisRunId = await startFactAnalysisRun(serviceRunId, tipSegments.length)
  }

  try {
    const occurrences = extractFactOccurrences({
      timelineSegments,
      events: events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        dataLevel: e.dataLevel,
        startMs: e.startMs,
        payload: e.payload as Record<string, unknown>
      })),
      tipSegments,
      parseReference: options.parseReference,
      policy: mergeFactPolicy()
    })

    throwIfAborted(options.signal)

    const version = nextVersionNumber(serviceRunId)
    const extraction = persistFactVersion({
      serviceRunId,
      version,
      analysisRunId,
      occurrences,
      conflicts: []
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    return { extraction, conflicts: [] }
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

export async function getCurrentFactExtraction(
  serviceRunId: string
): Promise<FactExtractionResult | null> {
  const db = getDb()
  const version = db
    .select()
    .from(serviceFactVersions)
    .where(
      and(
        eq(serviceFactVersions.serviceRunId, serviceRunId),
        eq(serviceFactVersions.status, 'CURRENT')
      )
    )
    .orderBy(desc(serviceFactVersions.version))
    .get()
  if (!version) return null

  const occurrences = db
    .select()
    .from(serviceFactOccurrences)
    .where(eq(serviceFactOccurrences.versionId, version.id))
    .orderBy(asc(serviceFactOccurrences.sequence))
    .all()
    .map(mapOccurrence)

  return {
    ...mapVersion(version),
    occurrences
  }
}

export async function getCurrentFactVersion(serviceRunId: string): Promise<FactVersion | null> {
  const extraction = await getCurrentFactExtraction(serviceRunId)
  if (!extraction) return null
  const { occurrences, ...version } = extraction
  void occurrences
  return version
}

export async function listFactOccurrences(
  factVersionId: string,
  options?: ListFactOccurrencesOptions
): Promise<FactOccurrence[]> {
  const db = getDb()
  const rows = db
    .select()
    .from(serviceFactOccurrences)
    .where(eq(serviceFactOccurrences.versionId, factVersionId))
    .orderBy(asc(serviceFactOccurrences.sequence))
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

export async function listFactOverrides(serviceRunId: string): Promise<FactOverride[]> {
  return listOverridesForRun(serviceRunId)
}

export async function listFactConflicts(factVersionId: string): Promise<FactConflict[]> {
  const db = getDb()
  return db
    .select()
    .from(serviceFactConflicts)
    .where(eq(serviceFactConflicts.factVersionId, factVersionId))
    .orderBy(asc(serviceFactConflicts.createdAt))
    .all()
    .map(mapConflict)
}

export async function getFactSummary(serviceRunId: string): Promise<FactExtractionSummary | null> {
  const extraction = await getCurrentFactExtraction(serviceRunId)
  if (!extraction) return null

  const overrides = listOverridesForRun(serviceRunId)
  const conflicts = await listFactConflicts(extraction.id)

  let proposedCount = 0
  let confirmedCount = 0
  let dismissedCount = 0
  let unresolvedCount = 0
  let displayedCount = 0
  let interpretedCount = 0
  for (const occurrence of extraction.occurrences) {
    if (occurrence.status === 'PROPOSED') proposedCount += 1
    else if (occurrence.status === 'CONFIRMED') confirmedCount += 1
    else if (occurrence.status === 'DISMISSED') dismissedCount += 1
    else if (occurrence.status === 'UNRESOLVED') unresolvedCount += 1
    if (occurrence.source === 'FACTUAL') displayedCount += 1
    else interpretedCount += 1
  }

  return {
    factVersionId: extraction.id,
    serviceRunId,
    version: extraction.version,
    occurrenceCount: extraction.occurrences.length,
    proposedCount,
    confirmedCount,
    dismissedCount,
    unresolvedCount,
    displayedCount,
    interpretedCount,
    overrideCount: overrides.length,
    conflictCount: conflicts.length
  }
}

export async function appendFactOverride(
  serviceRunId: string,
  input: AppendFactOverrideRepoInput
): Promise<FactOverride> {
  const current = await getCurrentFactExtraction(serviceRunId)
  if (!current) throw new Error('No current fact extraction for this service run')

  // Guard: edit_label cannot target DISPLAYED / FACTUAL occurrences at append time.
  if (input.kind === 'edit_label') {
    const targets = current.occurrences.filter((o) => input.targetOccurrenceIds.includes(o.id))
    if (targets.some((o) => o.source === 'FACTUAL' || o.kind.startsWith('DISPLAYED_'))) {
      throw new Error('edit_label is not allowed on DISPLAYED / FACTUAL occurrences')
    }
  }

  const db = getDb()
  const id = randomUUID()
  const now = new Date()
  db.insert(serviceFactOverrides)
    .values({
      id,
      serviceRunId,
      factVersionId: current.id,
      kind: input.kind,
      targetOccurrenceIdsJson: JSON.stringify(input.targetOccurrenceIds),
      editLabel: input.editLabel ?? null,
      note: input.note ?? null,
      createdAt: now
    })
    .run()

  const row = db.select().from(serviceFactOverrides).where(eq(serviceFactOverrides.id, id)).get()
  if (!row) throw new Error('Failed to append fact override')
  return mapOverride(row)
}

export async function regenerateFacts(
  serviceRunId: string,
  options: BuildFactsOptions = {}
): Promise<BuildFactsResult> {
  throwIfAborted(options.signal)

  const db = getDb()
  const run = db.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  if (!run) throw new Error('Service run not found')

  const { timelineSegments, tipSegments, events } = await loadExtractionInputs(serviceRunId)

  let analysisRunId: string | null = null
  if (options.recordAnalysisRun) {
    analysisRunId = await startFactAnalysisRun(serviceRunId, tipSegments.length, true)
  }

  try {
    const baseOccurrences = extractFactOccurrences({
      timelineSegments,
      events: events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        dataLevel: e.dataLevel,
        startMs: e.startMs,
        payload: e.payload as Record<string, unknown>
      })),
      tipSegments,
      parseReference: options.parseReference,
      policy: mergeFactPolicy()
    })

    const overrides = listOverridesForRun(serviceRunId)
    const persistedById = loadPersistedOccurrencesById(serviceRunId)
    const remapped = remapOverrideTargets(overrides, persistedById, baseOccurrences)
    const { occurrences, conflicts } = reapplyFactOverrides(baseOccurrences, remapped)

    throwIfAborted(options.signal)

    const version = nextVersionNumber(serviceRunId)
    const extraction = persistFactVersion({
      serviceRunId,
      version,
      analysisRunId,
      occurrences,
      conflicts
    })

    if (analysisRunId) {
      await transcriptRepository.completeAnalysisRun(analysisRunId, 'COMPLETE')
    }

    const conflictRows = await listFactConflicts(extraction.id)
    return { extraction, conflicts: conflictRows }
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
