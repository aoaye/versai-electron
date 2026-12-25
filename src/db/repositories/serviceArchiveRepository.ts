/**
 * Local service archive repository — projection, incremental ingest, activation,
 * deletion cascade for searchable derivatives (VRS-269).
 */

import { and, eq, max, ne } from 'drizzle-orm'
import { createHash, randomUUID } from 'node:crypto'
import { normalizeServiceTags, parseTagsJson } from '../../shared/serviceReview/slmReview'
import { getDb, getSqlite } from '../db'
import {
  deleteArchiveFtsForGeneration,
  deleteArchiveFtsForServiceRun,
  ensureArchiveChunksFtsTable,
  insertArchiveFtsRows
} from '../archiveFts'
import {
  archiveChunks,
  archiveIndexGenerations,
  archiveIngestJobs,
  archivedServices,
  clockMappingSegments,
  serviceEvents,
  serviceRuns
} from '../schema'
import {
  ARCHIVE_RETRIEVAL_ALLOCATION_POLICY,
  ARCHIVE_RETRIEVAL_PROFILE_VERSION,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY,
  type ArchiveLifecycleState,
  type ArchiveRetentionPolicy,
  type ArchiveRetrievalSurface,
  type ArchiveTombstone,
  type ArchivedService,
  type ArchivedServiceSummary,
  type ArchiveVisibility,
  parseArchivedServiceForwardCompat,
  nextDeletionGeneration,
  deleteArchive,
  cascadeTargetsForDelete
} from '../../shared/serviceArchive'
import type { ServiceRun } from '../../shared/serviceEvents'
import {
  ARCHIVE_CHUNK_PROFILE_VERSION,
  emptyIngestCheckpoint,
  type ArchiveChunk,
  type ArchiveIndexGenerationRecord,
  type ArchiveIngestCheckpoint,
  type ArchiveIngestJobRecord,
  type ArchiveIngestJobStatus,
  type ArchiveSourceDocument,
  type ArchiveSourceKey,
  isArchiveSourceKey
} from '../../shared/serviceArchive/ingestTypes'
import {
  archiveModelHash,
  chunkArchiveDocuments,
  hashArchiveText
} from '../../shared/serviceArchive/chunker'
import { HashEmbeddingEngine } from '../../main/retrieval/embeddingEngine'
import { quantizeInt8 } from '../../shared/retrieval/quantize'

export class ArchiveIngestError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'ArchiveIngestError'
    this.code = code
  }
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null
}

function mapGeneration(
  row: typeof archiveIndexGenerations.$inferSelect
): ArchiveIndexGenerationRecord {
  return {
    id: row.id,
    profileVersion: row.profileVersion,
    modelId: row.modelId,
    chunkProfileVersion: row.chunkProfileVersion,
    status: row.status as ArchiveIndexGenerationRecord['status'],
    isActive: row.isActive,
    ready: row.ready,
    rowCount: row.rowCount,
    checksum: row.checksum,
    exactMatrixBuilt: row.exactMatrixBuilt,
    exactMatrixRows: row.exactMatrixRows,
    dimension: row.dimension,
    quantization: row.quantization,
    errorMessage: row.errorMessage,
    builtAt: iso(row.builtAt),
    activatedAt: iso(row.activatedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}

function mapJob(row: typeof archiveIngestJobs.$inferSelect): ArchiveIngestJobRecord {
  const checkpoint = JSON.parse(row.checkpointJson) as ArchiveIngestCheckpoint
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    sourceKey: row.sourceKey as ArchiveSourceKey,
    deletionGeneration: row.deletionGeneration,
    status: row.status as ArchiveIngestJobStatus,
    sourceHash: row.sourceHash,
    checkpoint,
    errorMessage: row.errorMessage,
    generationId: row.generationId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    startedAt: iso(row.startedAt),
    completedAt: iso(row.completedAt)
  }
}

export function upsertArchivedService(archive: ArchivedService): ArchivedService {
  const db = getDb()
  const now = new Date()
  const payload = JSON.stringify(archive)
  db.insert(archivedServices)
    .values({
      serviceRunId: archive.serviceRunId,
      contractVersion: archive.contractVersion,
      lifecycleState: archive.lifecycleState,
      retentionJson: JSON.stringify(archive.retention),
      visibilityJson: JSON.stringify(archive.visibility),
      deletionGeneration: archive.deletionGeneration,
      evidenceRefsJson: JSON.stringify(archive.evidenceRefs),
      provenanceJson: JSON.stringify(archive.provenance),
      tombstoneJson: archive.tombstone ? JSON.stringify(archive.tombstone) : null,
      reviewedParticipantRefsJson: JSON.stringify(archive.reviewedParticipantRefs),
      archivedAt: new Date(archive.archivedAt),
      finalizedAt: archive.finalizedAt ? new Date(archive.finalizedAt) : null,
      reopenedAt: archive.reopenedAt ? new Date(archive.reopenedAt) : null,
      payloadJson: payload,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: archivedServices.serviceRunId,
      set: {
        contractVersion: archive.contractVersion,
        lifecycleState: archive.lifecycleState,
        retentionJson: JSON.stringify(archive.retention),
        visibilityJson: JSON.stringify(archive.visibility),
        deletionGeneration: archive.deletionGeneration,
        evidenceRefsJson: JSON.stringify(archive.evidenceRefs),
        provenanceJson: JSON.stringify(archive.provenance),
        tombstoneJson: archive.tombstone ? JSON.stringify(archive.tombstone) : null,
        reviewedParticipantRefsJson: JSON.stringify(archive.reviewedParticipantRefs),
        archivedAt: new Date(archive.archivedAt),
        finalizedAt: archive.finalizedAt ? new Date(archive.finalizedAt) : null,
        reopenedAt: archive.reopenedAt ? new Date(archive.reopenedAt) : null,
        payloadJson: payload,
        updatedAt: now
      }
    })
    .run()
  return archive
}

export function getArchivedService(serviceRunId: string): ArchivedService | null {
  const db = getDb()
  const row = db
    .select()
    .from(archivedServices)
    .where(eq(archivedServices.serviceRunId, serviceRunId))
    .get()
  if (!row) return null
  return parseArchivedServiceForwardCompat(JSON.parse(row.payloadJson))
}

function safeParse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback
  try {
    const parsed = JSON.parse(json)
    return parsed as T
  } catch {
    return fallback
  }
}

function summariseArchiveRow(
  row: typeof archivedServices.$inferSelect,
  run: ServiceRun | null
): ArchivedServiceSummary {
  const retention = safeParse<Partial<ArchiveRetentionPolicy>>(row.retentionJson, {})
  const visibility = safeParse<Partial<ArchiveVisibility>>(row.visibilityJson, {})
  const tombstone = safeParse<ArchiveTombstone | null>(row.tombstoneJson, null)
  return {
    serviceRunId: row.serviceRunId,
    lifecycleState: row.lifecycleState as ArchiveLifecycleState,
    deletionGeneration: row.deletionGeneration,
    archivedAt: row.archivedAt.toISOString(),
    finalizedAt: row.finalizedAt ? row.finalizedAt.toISOString() : null,
    reopenedAt: row.reopenedAt ? row.reopenedAt.toISOString() : null,
    retentionMode: retention.transcriptRetentionMode ?? 'OFF',
    allowsDurableArchive: Boolean(retention.allowsDurableArchive),
    tombstonedAt: tombstone?.tombstonedAt ?? null,
    mayIndex: Boolean(visibility.mayIndex),
    mayExport: Boolean(visibility.mayExport),
    title: run?.title ?? null,
    startedAt: run?.startedAt ? new Date(run.startedAt).toISOString() : null,
    endedAt: run?.endedAt ? new Date(run.endedAt).toISOString() : null,
    runStatus: (run?.status as ServiceRun['status'] | undefined) ?? null,
    series: run?.series ?? null,
    serviceType: run?.serviceType ?? null,
    tags: run?.tags ?? [],
    trimStartMs: run?.trimStartMs ?? null,
    trimEndMs: run?.trimEndMs ?? null
  }
}

function loadServiceRunsByIds(ids: readonly string[]): Map<string, ServiceRun> {
  if (ids.length === 0) return new Map()
  const db = getDb()
  const query = db.select().from(serviceRuns)
  // Keep the common detail/edit path indexed without a large IN clause on catalogue loads.
  const idsToLoad = new Set(ids)
  const rows =
    ids.length === 1
      ? query.where(eq(serviceRuns.id, ids[0]!)).all()
      : query.all().filter((row) => idsToLoad.has(row.id))
  const out = new Map<string, ServiceRun>()
  for (const row of rows) {
    out.set(row.id, {
      id: row.id,
      planId: row.planId ?? null,
      title: row.title,
      startedAt: row.startedAt,
      endedAt: row.endedAt ?? null,
      startSource: row.startSource as ServiceRun['startSource'],
      status: row.status as ServiceRun['status'],
      createdAt: row.createdAt,
      capabilitySnapshot: null,
      series: row.series ?? null,
      serviceType: row.serviceType ?? null,
      tags: parseTagsJson(row.tagsJson),
      trimStartMs: row.trimStartMs,
      trimEndMs: row.trimEndMs
    })
  }
  return out
}

/**
 * Bounded catalogue projection for the Archive workspace browse list (VRS-271).
 * Returns every archived service with its associated `service_runs` metadata when
 * present. Ordered by service startedAt DESC (nulls last), then archivedAt DESC.
 */
export function listArchivedServiceSummaries(options?: {
  includeDeleted?: boolean
}): ArchivedServiceSummary[] {
  const includeDeleted = options?.includeDeleted === true
  const db = getDb()
  const rows = db.select().from(archivedServices).all()
  const runs = loadServiceRunsByIds(rows.map((row) => row.serviceRunId))
  const summaries: ArchivedServiceSummary[] = []
  for (const row of rows) {
    const summary = summariseArchiveRow(row, runs.get(row.serviceRunId) ?? null)
    if (!includeDeleted && summary.lifecycleState === 'DELETED') continue
    summaries.push(summary)
  }
  summaries.sort((a, b) => {
    const aStart = a.startedAt ? new Date(a.startedAt).getTime() : Number.NEGATIVE_INFINITY
    const bStart = b.startedAt ? new Date(b.startedAt).getTime() : Number.NEGATIVE_INFINITY
    if (aStart !== bStart) return bStart - aStart
    const aArch = new Date(a.archivedAt).getTime()
    const bArch = new Date(b.archivedAt).getTime()
    return bArch - aArch
  })
  return summaries
}

/**
 * Detail projection for a single archived service. Returns the full
 * `ArchivedService` aggregate plus the `service_runs` snapshot fields the
 * Archive detail pane needs. `null` when the archive row is gone.
 */
export function renameArchivedService(id: string, title: string): boolean {
  const run = getArchivedServiceSummary(id)?.summary
  if (!run?.endedAt || run.tombstonedAt || run.lifecycleState === 'DELETED') return false
  return (
    getDb().update(serviceRuns).set({ title }).where(eq(serviceRuns.id, id)).run().changes === 1
  )
}

export function listExistingSeriesNames(): string[] {
  const rows = getDb().select({ series: serviceRuns.series }).from(serviceRuns).all()
  const seen = new Set<string>()
  const out: string[] = []
  for (const row of rows) {
    const clean = row.series?.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out.sort((a, b) => a.localeCompare(b))
}

export function updateArchivedServiceMetadata(
  id: string,
  patch: {
    title?: string
    series?: string | null
    serviceType?: string | null
    tags?: string[]
    trim?: { startMs: number | null; endMs: number | null }
  }
): boolean {
  const run = getArchivedServiceSummary(id)?.summary
  if (!run?.endedAt || run.tombstonedAt || run.lifecycleState === 'DELETED') return false
  const updates: Partial<typeof serviceRuns.$inferInsert> = {}
  if (patch.trim !== undefined) {
    if (run.runStatus !== 'ENDED' || !run.startedAt || run.lifecycleState === 'TOMBSTONED')
      return false
    const { startMs, endMs } = patch.trim
    if (startMs !== null || endMs !== null) {
      const db = getDb()
      const lastEvent =
        db
          .select({ ms: max(serviceEvents.startMs) })
          .from(serviceEvents)
          .where(eq(serviceEvents.serviceRunId, id))
          .get()?.ms ?? 0
      const lastMapping =
        db
          .select({ us: max(clockMappingSegments.observationEndUs) })
          .from(clockMappingSegments)
          .where(eq(clockMappingSegments.serviceRunId, id))
          .get()?.us ?? 0
      // Run dates use whole seconds. Allow one second for rounding and codec padding.
      const duration = Math.max(
        lastEvent,
        Math.ceil(lastMapping / 1000),
        Date.parse(run.endedAt) - Date.parse(run.startedAt)
      )
      const limit = duration + 1000
      if (startMs !== null && (!Number.isSafeInteger(startMs) || startMs < 0 || startMs >= limit))
        return false
      if (
        endMs !== null &&
        (!Number.isSafeInteger(endMs) || endMs <= (startMs ?? 0) || endMs > limit)
      )
        return false
    }
    updates.trimStartMs = startMs
    updates.trimEndMs = endMs
  }
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim()
    if (!trimmed) return false
    updates.title = trimmed
  }
  if (patch.series !== undefined) {
    updates.series = patch.series ? patch.series.trim() || null : null
  }
  if (patch.serviceType !== undefined) {
    updates.serviceType = patch.serviceType ? patch.serviceType.trim() || null : null
  }
  if (patch.tags !== undefined) {
    const normalized = normalizeServiceTags(patch.tags, 24)
    updates.tagsJson = normalized.length ? JSON.stringify(normalized) : null
  }
  if (Object.keys(updates).length === 0) return false
  return getDb().update(serviceRuns).set(updates).where(eq(serviceRuns.id, id)).run().changes === 1
}
export function getArchivedServiceSummary(
  serviceRunId: string
): { archive: ArchivedService; summary: ArchivedServiceSummary } | null {
  const db = getDb()
  const row = db
    .select()
    .from(archivedServices)
    .where(eq(archivedServices.serviceRunId, serviceRunId))
    .get()
  if (!row) return null
  const runs = loadServiceRunsByIds([serviceRunId])
  return {
    archive: parseArchivedServiceForwardCompat(JSON.parse(row.payloadJson)),
    summary: summariseArchiveRow(row, runs.get(serviceRunId) ?? null)
  }
}

export function getActiveArchiveGeneration(): ArchiveIndexGenerationRecord | null {
  const db = getDb()
  const row = db
    .select()
    .from(archiveIndexGenerations)
    .where(eq(archiveIndexGenerations.isActive, true))
    .get()
  return row ? mapGeneration(row) : null
}

export function getArchiveGeneration(id: string): ArchiveIndexGenerationRecord | null {
  const db = getDb()
  const row = db
    .select()
    .from(archiveIndexGenerations)
    .where(eq(archiveIndexGenerations.id, id))
    .get()
  return row ? mapGeneration(row) : null
}

export function listArchiveChunksForGeneration(generationId: string): Array<{
  id: string
  serviceRunId: string
  sourceKey: string
  contentHash: string
  modelHash: string
  searchText: string
  hasVector: boolean
}> {
  const db = getDb()
  return db
    .select()
    .from(archiveChunks)
    .where(eq(archiveChunks.generationId, generationId))
    .all()
    .map((row) => ({
      id: row.id,
      serviceRunId: row.serviceRunId,
      sourceKey: row.sourceKey,
      contentHash: row.contentHash,
      modelHash: row.modelHash,
      searchText: row.searchText,
      hasVector: row.vectorInt8 != null
    }))
}

/**
 * Enqueue an idempotent ingest job. Same (run, source, deletionGeneration) returns existing.
 */
export function enqueueArchiveIngestJob(input: {
  serviceRunId: string
  sourceKey: ArchiveSourceKey
  deletionGeneration: number
  sourceHash: string
}): ArchiveIngestJobRecord {
  if (!isArchiveSourceKey(input.sourceKey)) {
    throw new ArchiveIngestError('INVALID_SOURCE', `Unknown sourceKey: ${input.sourceKey}`)
  }
  const db = getDb()
  const existing = db
    .select()
    .from(archiveIngestJobs)
    .where(
      and(
        eq(archiveIngestJobs.serviceRunId, input.serviceRunId),
        eq(archiveIngestJobs.sourceKey, input.sourceKey),
        eq(archiveIngestJobs.deletionGeneration, input.deletionGeneration)
      )
    )
    .get()
  if (existing) {
    // Same source hash → reuse; different hash on completed job stays completed (caller bumps deletion gen).
    if (
      existing.sourceHash === input.sourceHash ||
      existing.status === 'pending' ||
      existing.status === 'running' ||
      existing.status === 'paused'
    ) {
      return mapJob(existing)
    }
    return mapJob(existing)
  }

  const now = new Date()
  const id = randomUUID()
  db.insert(archiveIngestJobs)
    .values({
      id,
      serviceRunId: input.serviceRunId,
      sourceKey: input.sourceKey,
      deletionGeneration: input.deletionGeneration,
      status: 'pending',
      sourceHash: input.sourceHash,
      checkpointJson: JSON.stringify(emptyIngestCheckpoint()),
      errorMessage: null,
      generationId: null,
      createdAt: now,
      updatedAt: now,
      startedAt: null,
      completedAt: null
    })
    .run()
  return getArchiveIngestJob(id)!
}

export function getArchiveIngestJob(id: string): ArchiveIngestJobRecord | null {
  const db = getDb()
  const row = db.select().from(archiveIngestJobs).where(eq(archiveIngestJobs.id, id)).get()
  return row ? mapJob(row) : null
}

export function listArchiveIngestJobs(filter?: {
  status?: ArchiveIngestJobStatus | ArchiveIngestJobStatus[]
  serviceRunId?: string
}): ArchiveIngestJobRecord[] {
  const db = getDb()
  let rows = db.select().from(archiveIngestJobs).all()
  if (filter?.serviceRunId) {
    rows = rows.filter((r) => r.serviceRunId === filter.serviceRunId)
  }
  if (filter?.status) {
    const statuses = Array.isArray(filter.status) ? filter.status : [filter.status]
    rows = rows.filter((r) => statuses.includes(r.status as ArchiveIngestJobStatus))
  }
  return rows.map(mapJob)
}

export function updateArchiveIngestJob(
  id: string,
  patch: {
    status?: ArchiveIngestJobStatus
    checkpoint?: ArchiveIngestCheckpoint
    errorMessage?: string | null
    generationId?: string | null
    startedAt?: Date | null
    completedAt?: Date | null
    sourceHash?: string
  }
): ArchiveIngestJobRecord {
  const db = getDb()
  const now = new Date()
  const set: Record<string, unknown> = { updatedAt: now }
  if (patch.status !== undefined) set.status = patch.status
  if (patch.checkpoint !== undefined) set.checkpointJson = JSON.stringify(patch.checkpoint)
  if (patch.errorMessage !== undefined) set.errorMessage = patch.errorMessage
  if (patch.generationId !== undefined) set.generationId = patch.generationId
  if (patch.startedAt !== undefined) set.startedAt = patch.startedAt
  if (patch.completedAt !== undefined) set.completedAt = patch.completedAt
  if (patch.sourceHash !== undefined) set.sourceHash = patch.sourceHash
  db.update(archiveIngestJobs).set(set).where(eq(archiveIngestJobs.id, id)).run()
  const row = getArchiveIngestJob(id)
  if (!row) throw new ArchiveIngestError('JOB_MISSING', `Ingest job ${id} not found`)
  return row
}

export function cancelArchiveIngestJob(id: string): ArchiveIngestJobRecord | null {
  const job = getArchiveIngestJob(id)
  if (!job) return null
  if (job.status === 'completed' || job.status === 'cancelled') return job
  return updateArchiveIngestJob(id, {
    status: 'cancelled',
    completedAt: new Date(),
    checkpoint: { ...job.checkpoint, lastError: 'cancelled' }
  })
}

function createBuildingGeneration(input: {
  modelId: string
  dimension: number
}): ArchiveIndexGenerationRecord {
  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  db.insert(archiveIndexGenerations)
    .values({
      id,
      profileVersion: ARCHIVE_RETRIEVAL_PROFILE_VERSION,
      modelId: input.modelId,
      chunkProfileVersion: ARCHIVE_CHUNK_PROFILE_VERSION,
      status: 'building',
      isActive: false,
      ready: false,
      rowCount: 0,
      checksum: '',
      exactMatrixBuilt: false,
      exactMatrixRows: 0,
      dimension: input.dimension,
      quantization: ARCHIVE_VECTOR_PERSISTENCE_POLICY.defaultQuantization,
      errorMessage: null,
      builtAt: null,
      activatedAt: null,
      createdAt: now,
      updatedAt: now
    })
    .run()
  return getArchiveGeneration(id)!
}

function copyUnaffectedChunks(input: {
  fromGenerationId: string
  toGenerationId: string
  serviceRunId: string
  affectedSourceKey: ArchiveSourceKey
}): number {
  const db = getDb()
  const rows = db
    .select()
    .from(archiveChunks)
    .where(
      and(
        eq(archiveChunks.generationId, input.fromGenerationId)
        // Copy all chunks except the affected source for this run; other runs copy fully.
        // For same run + affected source, skip; for other combinations, copy.
      )
    )
    .all()
    .filter((row) => {
      if (row.serviceRunId !== input.serviceRunId) return true
      return row.sourceKey !== input.affectedSourceKey
    })

  const now = new Date()
  for (const row of rows) {
    db.insert(archiveChunks)
      .values({
        id: `${input.toGenerationId}:${row.id}`,
        generationId: input.toGenerationId,
        serviceRunId: row.serviceRunId,
        sourceKey: row.sourceKey,
        sourceRecordId: row.sourceRecordId,
        deletionGeneration: row.deletionGeneration,
        ordinal: row.ordinal,
        text: row.text,
        searchText: row.searchText,
        contentHash: row.contentHash,
        modelHash: row.modelHash,
        metadataJson: row.metadataJson,
        vectorInt8: row.vectorInt8,
        createdAt: now
      })
      .run()
  }
  return rows.length
}

function insertChunksForGeneration(input: {
  generationId: string
  serviceRunId: string
  deletionGeneration: number
  chunks: ArchiveChunk[]
  vectors?: Map<string, Buffer>
}): void {
  const db = getDb()
  const now = new Date()
  for (const chunk of input.chunks) {
    db.insert(archiveChunks)
      .values({
        id: `${input.generationId}:${chunk.id}`,
        generationId: input.generationId,
        serviceRunId: input.serviceRunId,
        sourceKey: chunk.sourceKey,
        sourceRecordId: chunk.sourceRecordId,
        deletionGeneration: input.deletionGeneration,
        ordinal: chunk.ordinal,
        text: chunk.text,
        searchText: chunk.searchText,
        contentHash: chunk.contentHash,
        modelHash: chunk.modelHash,
        metadataJson: JSON.stringify(chunk.metadata),
        vectorInt8: input.vectors?.get(chunk.id) ?? null,
        createdAt: now
      })
      .run()
  }
}

function rebuildFtsForGeneration(generationId: string): number {
  ensureArchiveChunksFtsTable()
  deleteArchiveFtsForGeneration(generationId)
  const db = getDb()
  const rows = db
    .select()
    .from(archiveChunks)
    .where(eq(archiveChunks.generationId, generationId))
    .all()
  insertArchiveFtsRows(
    rows.map((row) => ({
      chunkId: row.id,
      generationId: row.generationId,
      serviceRunId: row.serviceRunId,
      sourceKey: row.sourceKey,
      searchText: row.searchText
    }))
  )
  return rows.length
}

function generationChecksum(generationId: string): string {
  const db = getDb()
  const rows = db
    .select({
      id: archiveChunks.id,
      contentHash: archiveChunks.contentHash,
      modelHash: archiveChunks.modelHash
    })
    .from(archiveChunks)
    .where(eq(archiveChunks.generationId, generationId))
    .all()
    .sort((a, b) => a.id.localeCompare(b.id))
  const h = createHash('sha256')
  for (const row of rows) {
    h.update(row.id)
    h.update(row.contentHash)
    h.update(row.modelHash)
  }
  return h.digest('hex')
}

/**
 * Atomically activate a ready generation. Prior active remains until this commits.
 */
export function activateArchiveGeneration(generationId: string): ArchiveIndexGenerationRecord {
  const db = getDb()
  const record = getArchiveGeneration(generationId)
  if (!record) {
    throw new ArchiveIngestError('GENERATION_MISSING', `Generation ${generationId} not found`)
  }
  if (!record.ready && record.status !== 'ready' && record.status !== 'active') {
    throw new ArchiveIngestError(
      'GENERATION_NOT_READY',
      `Generation ${generationId} is not ready (status=${record.status})`
    )
  }

  const now = new Date()
  db.transaction((tx) => {
    tx.update(archiveIndexGenerations)
      .set({ isActive: false, status: 'superseded', updatedAt: now })
      .where(
        and(
          eq(archiveIndexGenerations.isActive, true),
          ne(archiveIndexGenerations.id, generationId)
        )
      )
      .run()
    tx.update(archiveIndexGenerations)
      .set({
        isActive: true,
        ready: true,
        status: 'active',
        activatedAt: now,
        updatedAt: now
      })
      .where(eq(archiveIndexGenerations.id, generationId))
      .run()
  })

  const activated = getArchiveGeneration(generationId)
  if (!activated?.isActive) {
    throw new ArchiveIngestError('ACTIVATE_FAILED', `Failed to activate generation ${generationId}`)
  }
  return activated
}

export interface BuildArchiveGenerationOptions {
  serviceRunId: string
  sourceKey: ArchiveSourceKey
  deletionGeneration: number
  documents: readonly ArchiveSourceDocument[]
  surface?: ArchiveRetrievalSurface | 'main'
  modelId?: string
  signal?: AbortSignal
  /** When true, skip exact matrix even if under cap (tests). */
  skipExactMatrix?: boolean
}

export interface BuildArchiveGenerationResult {
  generation: ArchiveIndexGenerationRecord
  chunksWritten: number
  copiedUnaffected: number
  exactMatrixBuilt: boolean
  skippedUnchanged: boolean
}

/**
 * Incremental rebuild for one source: copy unaffected chunks from active generation,
 * write new chunks for the source, always FTS, exact matrix when under cap + allowed surface.
 * Marks generation ready but does not activate — caller activates after success.
 */
export async function buildArchiveGeneration(
  options: BuildArchiveGenerationOptions
): Promise<BuildArchiveGenerationResult> {
  if (options.signal?.aborted) {
    throw new ArchiveIngestError('CANCELLED', 'Archive ingest cancelled')
  }

  const modelId = options.modelId ?? ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin
  const dimension = ARCHIVE_VECTOR_PERSISTENCE_POLICY.defaultDimension
  const surface = options.surface ?? 'archive_workspace'

  const sourceHash = hashArchiveText(
    options.documents.map((d) => `${d.sourceRecordId}:${d.sourceHash}`).join('|')
  )

  const active = getActiveArchiveGeneration()
  if (active) {
    const existingForSource = listArchiveChunksForGeneration(active.id).filter(
      (c) => c.serviceRunId === options.serviceRunId && c.sourceKey === options.sourceKey
    )
    const docs = chunkArchiveDocuments(options.serviceRunId, options.documents, { modelId })
    const newHashes = docs.map((c) => c.contentHash).sort()
    const oldHashes = existingForSource.map((c) => c.contentHash).sort()
    if (
      newHashes.length === oldHashes.length &&
      newHashes.every((h, i) => h === oldHashes[i]) &&
      existingForSource.every((c) => c.modelHash === archiveModelHash(modelId))
    ) {
      return {
        generation: active,
        chunksWritten: 0,
        copiedUnaffected: 0,
        exactMatrixBuilt: active.exactMatrixBuilt,
        skippedUnchanged: true
      }
    }
  }

  const generation = createBuildingGeneration({ modelId, dimension })
  let copiedUnaffected = 0
  if (active) {
    copiedUnaffected = copyUnaffectedChunks({
      fromGenerationId: active.id,
      toGenerationId: generation.id,
      serviceRunId: options.serviceRunId,
      affectedSourceKey: options.sourceKey
    })
  }

  if (options.signal?.aborted) {
    markGenerationFailed(generation.id, 'cancelled')
    throw new ArchiveIngestError('CANCELLED', 'Archive ingest cancelled')
  }

  const chunks = chunkArchiveDocuments(options.serviceRunId, options.documents, { modelId })
  const db = getDb()
  const provisionalRowCount = copiedUnaffected + chunks.length

  const allowExact =
    !options.skipExactMatrix &&
    provisionalRowCount <= ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.exactMatrixMaxRows &&
    (surface === 'archive_workspace' || surface === 'main')

  const vectors = new Map<string, Buffer>()
  if (allowExact && chunks.length > 0) {
    const engine = new HashEmbeddingEngine({ dimension })
    const embeddings = await engine.embed(
      chunks.map((c) => c.text),
      'passage'
    )
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i]!
      const floatVec = embeddings[i]!
      const quantized = quantizeInt8(floatVec)
      vectors.set(
        chunk.id,
        Buffer.from(quantized.buffer, quantized.byteOffset, quantized.byteLength)
      )
    }
  }

  // When copying, also clear vectors on copied rows if we cannot build exact matrix for full gen.
  insertChunksForGeneration({
    generationId: generation.id,
    serviceRunId: options.serviceRunId,
    deletionGeneration: options.deletionGeneration,
    chunks,
    vectors: allowExact ? vectors : undefined
  })

  if (options.signal?.aborted) {
    markGenerationFailed(generation.id, 'cancelled')
    throw new ArchiveIngestError('CANCELLED', 'Archive ingest cancelled')
  }

  // If exact matrix allowed, ensure copied rows keep vectors; if not allowed, strip vectors.
  if (!allowExact) {
    db.update(archiveChunks)
      .set({ vectorInt8: null })
      .where(eq(archiveChunks.generationId, generation.id))
      .run()
  } else if (copiedUnaffected > 0) {
    // Re-embed any copied rows missing vectors (safety).
    const missing = db
      .select()
      .from(archiveChunks)
      .where(eq(archiveChunks.generationId, generation.id))
      .all()
      .filter((r) => r.vectorInt8 == null)
    if (missing.length > 0) {
      const engine = new HashEmbeddingEngine({ dimension })
      const embeddings = await engine.embed(
        missing.map((r) => r.text),
        'passage'
      )
      for (let i = 0; i < missing.length; i += 1) {
        const row = missing[i]!
        const quantized = quantizeInt8(embeddings[i]!)
        const buf = Buffer.from(quantized.buffer, quantized.byteOffset, quantized.byteLength)
        db.update(archiveChunks).set({ vectorInt8: buf }).where(eq(archiveChunks.id, row.id)).run()
      }
    }
  }

  const ftsCount = rebuildFtsForGeneration(generation.id)
  const checksum = generationChecksum(generation.id)
  const now = new Date()
  const exactMatrixRows = allowExact ? ftsCount : 0

  db.update(archiveIndexGenerations)
    .set({
      status: 'ready',
      ready: true,
      rowCount: ftsCount,
      checksum,
      exactMatrixBuilt: allowExact,
      exactMatrixRows,
      builtAt: now,
      updatedAt: now,
      errorMessage: null
    })
    .where(eq(archiveIndexGenerations.id, generation.id))
    .run()

  void sourceHash
  return {
    generation: getArchiveGeneration(generation.id)!,
    chunksWritten: chunks.length,
    copiedUnaffected,
    exactMatrixBuilt: allowExact,
    skippedUnchanged: false
  }
}

function markGenerationFailed(generationId: string, message: string): void {
  const db = getDb()
  db.update(archiveIndexGenerations)
    .set({
      status: 'failed',
      ready: false,
      isActive: false,
      errorMessage: message,
      updatedAt: new Date()
    })
    .where(eq(archiveIndexGenerations.id, generationId))
    .run()
}

/**
 * Clear all searchable archive derivatives for a run (FTS, chunks, vectors, jobs).
 * Bumps deletionGeneration on the archived_services row when present.
 * Must complete before callers report delete/purge complete.
 */
export function cascadeArchiveSearchIndexesForRun(serviceRunId: string): {
  deletionGeneration: number
  chunksDeleted: number
  ftsCleared: boolean
  jobsCancelled: number
  targets: readonly string[]
} {
  const db = getDb()
  const archive = getArchivedService(serviceRunId)

  const result = db.transaction((tx) => {
    const openJobs = tx
      .select()
      .from(archiveIngestJobs)
      .where(eq(archiveIngestJobs.serviceRunId, serviceRunId))
      .all()
      .filter((j) => j.status === 'pending' || j.status === 'running' || j.status === 'paused')

    for (const job of openJobs) {
      tx.update(archiveIngestJobs)
        .set({
          status: 'cancelled',
          updatedAt: new Date(),
          completedAt: new Date(),
          errorMessage: 'cascade_delete'
        })
        .where(eq(archiveIngestJobs.id, job.id))
        .run()
    }

    const chunksDeleted = tx
      .delete(archiveChunks)
      .where(eq(archiveChunks.serviceRunId, serviceRunId))
      .run().changes

    return { chunksDeleted, jobsCancelled: openJobs.length }
  })

  // FTS is raw SQL — clear after relational delete, before reporting complete.
  deleteArchiveFtsForServiceRun(serviceRunId)

  let deletionGeneration = archive?.deletionGeneration ?? 0
  if (archive) {
    // Idempotent: already DELETED with derivatives cleared — do not bump again.
    const alreadyCleared =
      archive.lifecycleState === 'DELETED' &&
      result.chunksDeleted === 0 &&
      result.jobsCancelled === 0
    if (!alreadyCleared) {
      const finalArchive =
        archive.lifecycleState === 'DELETED'
          ? {
              ...archive,
              deletionGeneration: nextDeletionGeneration(archive.deletionGeneration)
            }
          : deleteArchive(archive)
      deletionGeneration = finalArchive.deletionGeneration
      upsertArchivedService(finalArchive)
    }
  }

  return {
    deletionGeneration,
    chunksDeleted: result.chunksDeleted,
    ftsCleared: true,
    jobsCancelled: result.jobsCancelled,
    targets: [...cascadeTargetsForDelete()]
  }
}

/**
 * Reconcile orphan chunks/FTS rows that do not belong to any ready/active generation,
 * and jobs stuck in running after crash.
 */
export function reconcileArchiveIndexOrphans(): {
  orphanChunksDeleted: number
  orphanFtsDeleted: number
  jobsReset: number
} {
  const db = getDb()
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()

  const liveGens = new Set(
    db
      .select()
      .from(archiveIndexGenerations)
      .all()
      .filter((g) => g.status === 'active' || g.status === 'ready' || g.status === 'building')
      .map((g) => g.id)
  )

  const allChunks = db.select().from(archiveChunks).all()
  let orphanChunksDeleted = 0
  for (const chunk of allChunks) {
    if (!liveGens.has(chunk.generationId)) {
      orphanChunksDeleted += db
        .delete(archiveChunks)
        .where(eq(archiveChunks.id, chunk.id))
        .run().changes
    }
  }

  // Drop FTS rows whose generation is gone or failed/superseded without active.
  const ftsRows = sqlite
    .prepare('SELECT chunk_id, generation_id FROM archive_chunks_fts')
    .all() as Array<{ chunk_id: string; generation_id: string }>
  let orphanFtsDeleted = 0
  const del = sqlite.prepare('DELETE FROM archive_chunks_fts WHERE chunk_id = ?')
  for (const row of ftsRows) {
    if (!liveGens.has(row.generation_id)) {
      del.run(row.chunk_id)
      orphanFtsDeleted += 1
    }
  }

  // Reset crashed running jobs to paused so host can resume.
  const running = listArchiveIngestJobs({ status: 'running' })
  for (const job of running) {
    updateArchiveIngestJob(job.id, {
      status: 'paused',
      checkpoint: { ...job.checkpoint, lastError: 'reconcile_resume' }
    })
  }

  // Failed building generations that were never activated — mark failed leftover cleaned.
  const building = db
    .select()
    .from(archiveIndexGenerations)
    .where(eq(archiveIndexGenerations.status, 'building'))
    .all()
  for (const gen of building) {
    markGenerationFailed(gen.id, 'reconcile_orphan_building')
  }

  return {
    orphanChunksDeleted,
    orphanFtsDeleted,
    jobsReset: running.length
  }
}

export function countActiveArchiveSearchDerivatives(serviceRunId: string): {
  chunks: number
  fts: number
} {
  const active = getActiveArchiveGeneration()
  const db = getDb()
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  if (!active) {
    const fts = sqlite
      .prepare('SELECT COUNT(*) AS c FROM archive_chunks_fts WHERE service_run_id = ?')
      .get(serviceRunId) as { c: number }
    const chunks = db
      .select()
      .from(archiveChunks)
      .where(eq(archiveChunks.serviceRunId, serviceRunId))
      .all().length
    return { chunks, fts: fts.c }
  }
  const chunks = db
    .select()
    .from(archiveChunks)
    .where(
      and(eq(archiveChunks.serviceRunId, serviceRunId), eq(archiveChunks.generationId, active.id))
    )
    .all().length
  const fts = sqlite
    .prepare(
      'SELECT COUNT(*) AS c FROM archive_chunks_fts WHERE service_run_id = ? AND generation_id = ?'
    )
    .get(serviceRunId, active.id) as { c: number }
  return { chunks, fts: fts.c }
}

/* -------------------------------------------------------------------------- */
/* VRS-270 — search-facing repository helpers                                  */
/* -------------------------------------------------------------------------- */

/** Per-archived-service metadata needed to gate/rank search hits. */
export interface ActiveArchiveServiceMeta {
  serviceRunId: string
  lifecycleState: ArchiveLifecycleState
  mayIndex: boolean
  deletionGeneration: number
  /** service_runs.startedAt, for date filters — null when the run row is gone. */
  startedAt: Date | null
}

/** Row from the active generation, parsed for direct search consumption. */
export interface ActiveArchiveChunkRow {
  id: string
  serviceRunId: string
  sourceKey: string
  sourceRecordId: string
  ordinal: number
  text: string
  searchText: string
  contentHash: string
  modelHash: string
  metadata: Record<string, unknown>
  /** Chunk's own recorded deletionGeneration — compared against the service's current one. */
  deletionGeneration: number
  vectorInt8: Buffer | null
}

/**
 * Map of serviceRunId → search-facing metadata for every archived service.
 * Runs without an archived_services row are omitted (nothing to gate).
 */
export function loadActiveArchiveServiceMap(): Map<string, ActiveArchiveServiceMeta> {
  const db = getDb()
  const archives = db.select().from(archivedServices).all()
  const runIds = new Set(archives.map((row) => row.serviceRunId))
  const runRows =
    runIds.size === 0
      ? []
      : db
          .select()
          .from(serviceRuns)
          .all()
          .filter((row) => runIds.has(row.id))
  const runById = new Map(runRows.map((row) => [row.id, row]))

  const out = new Map<string, ActiveArchiveServiceMeta>()
  for (const row of archives) {
    let mayIndex = true
    try {
      const visibility = JSON.parse(row.visibilityJson) as ArchiveVisibility
      mayIndex = Boolean(visibility?.mayIndex)
    } catch {
      mayIndex = false
    }
    out.set(row.serviceRunId, {
      serviceRunId: row.serviceRunId,
      lifecycleState: row.lifecycleState as ArchiveLifecycleState,
      mayIndex,
      deletionGeneration: row.deletionGeneration,
      startedAt: runById.get(row.serviceRunId)?.startedAt ?? null
    })
  }
  return out
}

/**
 * Load the active generation's chunk rows in one bounded pass. The archive
 * exact-matrix cap keeps this comfortably in memory. Vectors are only loaded
 * when the caller asks (semantic arm) so the lexical path stays cheap.
 */
export function loadActiveArchiveChunks(options?: { includeVectors?: boolean }): {
  generation: ArchiveIndexGenerationRecord | null
  chunks: ActiveArchiveChunkRow[]
} {
  const generation = getActiveArchiveGeneration()
  if (!generation) return { generation: null, chunks: [] }
  const db = getDb()
  const rows = db
    .select()
    .from(archiveChunks)
    .where(eq(archiveChunks.generationId, generation.id))
    .all()
  const includeVectors = options?.includeVectors === true
  const chunks: ActiveArchiveChunkRow[] = rows.map((row) => {
    let metadata: Record<string, unknown> = {}
    try {
      const parsed = JSON.parse(row.metadataJson)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        metadata = parsed as Record<string, unknown>
      }
    } catch {
      metadata = {}
    }
    return {
      id: row.id,
      serviceRunId: row.serviceRunId,
      sourceKey: row.sourceKey,
      sourceRecordId: row.sourceRecordId,
      ordinal: row.ordinal,
      text: row.text,
      searchText: row.searchText,
      contentHash: row.contentHash,
      modelHash: row.modelHash,
      metadata,
      deletionGeneration: row.deletionGeneration,
      vectorInt8: includeVectors ? ((row.vectorInt8 as Buffer | null) ?? null) : null
    }
  })
  return { generation, chunks }
}
