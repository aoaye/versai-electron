/**
 * Archive maintenance host (VRS-273).
 *
 * Orchestrates the VRS-269 enqueue/build/activate/reconcile/cascade pipeline
 * for:
 *   • Read-only integrity audit (extends reconcileArchiveIndexOrphans).
 *   • Resumable scoped/full rebuild driven by `loadArchiveDocumentsForSource`.
 *   • Best-effort VACUUM compaction with honest SQLite / backup residuals.
 *
 * Never forks a second activate path. Never copies superseded chunk text for
 * a run whose sources were purged (deletionGeneration advanced); the pinned
 * checkpoint refuses those runs during resume.
 */

import { getDb, getSqlite, isDatabaseInitialized } from '../../db/db'
import { archiveChunks, archiveIndexGenerations, archivedServices } from '../../db/schema'
import {
  activateArchiveGeneration,
  buildArchiveGeneration,
  cascadeArchiveSearchIndexesForRun,
  getArchivedService,
  reconcileArchiveIndexOrphans,
  loadActiveArchiveServiceMap,
  ArchiveIngestError
} from '../../db/repositories/serviceArchiveRepository'
import {
  ARCHIVE_CHUNK_PROFILE_VERSION,
  type ArchiveSourceDocument,
  type ArchiveSourceKey,
  ARCHIVE_SOURCE_KEYS
} from '../../shared/serviceArchive/ingestTypes'
import {
  ARCHIVE_RETRIEVAL_PROFILE_VERSION,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY,
  archiveMaintenanceRequestSchema,
  defaultArchiveEraseLimitations,
  emptyMaintenanceCheckpoint,
  emptyMaintenanceProgress,
  type ArchiveCompactResult,
  type ArchiveEraseLimitation,
  type ArchiveIntegrityIssue,
  type ArchiveIntegrityReport,
  type ArchiveMaintenanceOpKind,
  type ArchiveMaintenanceRequest,
  type ArchiveMaintenanceScope,
  type ArchiveMaintenanceStatusRecord
} from '../../shared/serviceArchive'
import { ARCHIVE_MIN_FREE_BYTES, assertArchiveDiskSpace, getArchiveFreeBytes } from './diskGuard'
import { shouldYieldArchiveIngest } from './liveWorkload'

/* ---------------------------------------------------------------------- */
/* Injection points (documentLoader + backup guard)                       */
/* ---------------------------------------------------------------------- */

type DocumentLoader = (
  serviceRunId: string,
  sourceKey: ArchiveSourceKey
) => Promise<ArchiveSourceDocument[]>

let documentLoader: DocumentLoader = async () => []

export function setArchiveMaintenanceDocumentLoader(loader: DocumentLoader): void {
  documentLoader = loader
}

type BackupGuard = () => boolean
let backupGuard: BackupGuard = () => false

/** Set true while `app:importBackup` has the database closed. */
export function setArchiveMaintenanceBackupBusy(next: BackupGuard | boolean): void {
  backupGuard = typeof next === 'function' ? next : () => next
}

export class ArchiveMaintenanceRefused extends Error {
  readonly code: 'BACKUP_BUSY' | 'LOW_DISK' | 'DB_UNAVAILABLE'
  constructor(code: 'BACKUP_BUSY' | 'LOW_DISK' | 'DB_UNAVAILABLE', message: string) {
    super(message)
    this.name = 'ArchiveMaintenanceRefused'
    this.code = code
  }
}

/* ---------------------------------------------------------------------- */
/* In-memory maintenance registry                                         */
/* ---------------------------------------------------------------------- */

const statusByRequest = new Map<string, ArchiveMaintenanceStatusRecord>()
const controllersByRequest = new Map<string, AbortController>()

function iso(): string {
  return new Date().toISOString()
}

function updateStatus(
  requestId: string,
  patch: Partial<ArchiveMaintenanceStatusRecord>
): ArchiveMaintenanceStatusRecord {
  const existing = statusByRequest.get(requestId)
  if (!existing) {
    throw new ArchiveMaintenanceError(
      'STATUS_MISSING',
      `Maintenance request ${requestId} not found`
    )
  }
  const merged: ArchiveMaintenanceStatusRecord = {
    ...existing,
    ...patch,
    updatedAt: iso()
  }
  statusByRequest.set(requestId, merged)
  return merged
}

export function getArchiveMaintenanceStatus(
  requestId: string
): ArchiveMaintenanceStatusRecord | null {
  return statusByRequest.get(requestId) ?? null
}

export function listArchiveMaintenanceStatuses(): ArchiveMaintenanceStatusRecord[] {
  return Array.from(statusByRequest.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function cancelArchiveMaintenance(requestId: string): ArchiveMaintenanceStatusRecord | null {
  const controller = controllersByRequest.get(requestId)
  controller?.abort()
  const record = statusByRequest.get(requestId)
  if (!record) return null
  if (record.status === 'completed' || record.status === 'cancelled') return record
  const cancelled = updateStatus(requestId, {
    status: 'cancelled',
    completedAt: iso(),
    errorMessage: record.errorMessage ?? 'cancelled'
  })
  return cancelled
}

export function resetArchiveMaintenanceHostForTests(): void {
  for (const controller of controllersByRequest.values()) controller.abort()
  controllersByRequest.clear()
  statusByRequest.clear()
  documentLoader = async () => []
  backupGuard = () => false
}

/* ---------------------------------------------------------------------- */
/* Errors                                                                 */
/* ---------------------------------------------------------------------- */

export class ArchiveMaintenanceError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'ArchiveMaintenanceError'
    this.code = code
  }
}

/* ---------------------------------------------------------------------- */
/* Public entry point                                                     */
/* ---------------------------------------------------------------------- */

export async function runArchiveMaintenance(
  input: ArchiveMaintenanceRequest
): Promise<ArchiveMaintenanceStatusRecord> {
  const parsed = archiveMaintenanceRequestSchema.parse(input)

  const created: ArchiveMaintenanceStatusRecord = {
    requestId: parsed.requestId,
    kind: parsed.kind,
    status: 'pending',
    reason: parsed.reason ?? null,
    scope: parsed.scope ?? null,
    checkpoint: null,
    progress: emptyMaintenanceProgress(),
    createdAt: iso(),
    updatedAt: iso(),
    startedAt: null,
    completedAt: null,
    errorMessage: null,
    auditReport: null,
    compactResult: null,
    limitations: defaultArchiveEraseLimitations()
  }
  statusByRequest.set(parsed.requestId, created)

  if (backupGuard()) {
    return updateStatus(parsed.requestId, {
      status: 'failed',
      completedAt: iso(),
      errorMessage:
        'Refused: backup import is holding the database closed. Try again once import completes.'
    })
  }
  if (!isDatabaseInitialized()) {
    return updateStatus(parsed.requestId, {
      status: 'failed',
      completedAt: iso(),
      errorMessage: 'Refused: archive database is not initialized.'
    })
  }

  const controller = new AbortController()
  controllersByRequest.set(parsed.requestId, controller)
  updateStatus(parsed.requestId, {
    status: 'running',
    startedAt: iso()
  })

  try {
    switch (parsed.kind) {
      case 'audit':
        return await runAudit(parsed.requestId)
      case 'reconcile':
        return runReconcile(parsed.requestId)
      case 'scoped_rebuild':
      case 'full_rebuild':
        return await runRebuild(parsed.requestId, parsed.kind, parsed.scope, controller.signal)
      case 'compact':
        return await runCompact(
          parsed.requestId,
          parsed.compactMinFreeBytes ?? ARCHIVE_MIN_FREE_BYTES
        )
      default: {
        const _exhaustive: never = parsed.kind
        void _exhaustive
        return updateStatus(parsed.requestId, {
          status: 'failed',
          completedAt: iso(),
          errorMessage: `Unknown maintenance kind: ${String(parsed.kind)}`
        })
      }
    }
  } catch (err) {
    if (controller.signal.aborted) {
      return updateStatus(parsed.requestId, {
        status: 'cancelled',
        completedAt: iso(),
        errorMessage: 'cancelled'
      })
    }
    if (err instanceof ArchiveMaintenanceRefused) {
      return updateStatus(parsed.requestId, {
        status: 'failed',
        completedAt: iso(),
        errorMessage: err.message
      })
    }
    return updateStatus(parsed.requestId, {
      status: 'failed',
      completedAt: iso(),
      errorMessage: err instanceof Error ? err.message : String(err)
    })
  } finally {
    if (controllersByRequest.get(parsed.requestId) === controller) {
      controllersByRequest.delete(parsed.requestId)
    }
  }
}

/* ---------------------------------------------------------------------- */
/* Integrity audit — read-only                                             */
/* ---------------------------------------------------------------------- */

/**
 * Build a read-only integrity report. Does not mutate `archived_services`,
 * `archive_chunks`, or `archive_chunks_fts` — orphan detection is by
 * inspection only. Use `reconcile` to clean the orphans it flags.
 */
export function buildArchiveIntegrityReport(): ArchiveIntegrityReport {
  const db = getDb()
  const sqlite = getSqlite()

  const archives = db.select().from(archivedServices).all()
  const archiveByRun = new Map<string, (typeof archives)[number]>()
  for (const row of archives) archiveByRun.set(row.serviceRunId, row)

  const generations = db.select().from(archiveIndexGenerations).all()
  const genById = new Map(generations.map((g) => [g.id, g]))
  const liveGenIds = new Set(
    generations
      .filter((g) => g.status === 'active' || g.status === 'ready' || g.status === 'building')
      .map((g) => g.id)
  )
  const active = generations.find((g) => g.isActive) ?? null

  const chunks = db.select().from(archiveChunks).all()

  const issues: ArchiveIntegrityIssue[] = []
  const totals = {
    archivedServices: archives.length,
    chunks: chunks.length,
    ftsRows: 0,
    orphanChunks: 0,
    orphanFtsRows: 0,
    missingServices: 0,
    staleChunks: 0,
    corruptChunks: 0,
    futureVersionChunks: 0
  }

  const runsWithActiveChunks = new Set<string>()

  for (const chunk of chunks) {
    if (!liveGenIds.has(chunk.generationId)) {
      totals.orphanChunks += 1
      issues.push({
        kind: 'orphan',
        serviceRunId: chunk.serviceRunId,
        sourceKey: chunk.sourceKey as ArchiveSourceKey,
        chunkId: chunk.id,
        generationId: chunk.generationId,
        detail: 'Chunk belongs to a generation that is no longer live.'
      })
      continue
    }
    const generation = genById.get(chunk.generationId)!
    if (active && chunk.generationId === active.id) {
      runsWithActiveChunks.add(chunk.serviceRunId)
    }
    // Corrupt shape: empty text/hash/metadata.
    if (
      !chunk.text.trim() ||
      !chunk.contentHash ||
      !chunk.modelHash ||
      chunk.metadataJson == null
    ) {
      totals.corruptChunks += 1
      issues.push({
        kind: 'corrupt',
        serviceRunId: chunk.serviceRunId,
        sourceKey: chunk.sourceKey as ArchiveSourceKey,
        chunkId: chunk.id,
        generationId: chunk.generationId,
        detail: 'Chunk row is missing required fields.'
      })
    } else {
      try {
        const parsed = JSON.parse(chunk.metadataJson)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('metadata is not an object')
        }
      } catch (e) {
        totals.corruptChunks += 1
        issues.push({
          kind: 'corrupt',
          serviceRunId: chunk.serviceRunId,
          sourceKey: chunk.sourceKey as ArchiveSourceKey,
          chunkId: chunk.id,
          generationId: chunk.generationId,
          detail: `Chunk metadata JSON invalid: ${e instanceof Error ? e.message : String(e)}`
        })
      }
    }

    // Future-version: chunk profile or model id we do not know about (freeze mismatch).
    const knownChunkProfile = generation.chunkProfileVersion
    const knownModelId = generation.modelId
    if (
      knownChunkProfile !== ARCHIVE_CHUNK_PROFILE_VERSION ||
      knownModelId !== ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin
    ) {
      totals.futureVersionChunks += 1
      issues.push({
        kind: 'future_version',
        serviceRunId: chunk.serviceRunId,
        sourceKey: chunk.sourceKey as ArchiveSourceKey,
        chunkId: chunk.id,
        generationId: chunk.generationId,
        detail: `Generation pinned to chunkProfile=${knownChunkProfile} model=${knownModelId}; this build expects ${ARCHIVE_CHUNK_PROFILE_VERSION} / ${ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin}.`
      })
    }

    // Stale: chunk's own recorded deletionGeneration is behind the archive's current one.
    const archiveRow = archiveByRun.get(chunk.serviceRunId)
    if (archiveRow && chunk.deletionGeneration < archiveRow.deletionGeneration) {
      totals.staleChunks += 1
      issues.push({
        kind: 'stale',
        serviceRunId: chunk.serviceRunId,
        sourceKey: chunk.sourceKey as ArchiveSourceKey,
        chunkId: chunk.id,
        generationId: chunk.generationId,
        detail: 'Chunk deletionGeneration is behind the archive; a rebuild is required.',
        chunkDeletionGeneration: chunk.deletionGeneration,
        archiveDeletionGeneration: archiveRow.deletionGeneration
      })
    }
  }

  // Missing: retained archives with no chunks under the active generation.
  if (active) {
    for (const archive of archives) {
      if (archive.lifecycleState === 'DELETED') continue
      if (!runsWithActiveChunks.has(archive.serviceRunId)) {
        totals.missingServices += 1
        issues.push({
          kind: 'missing',
          serviceRunId: archive.serviceRunId,
          sourceKey: null,
          chunkId: null,
          generationId: active.id,
          detail: 'Archived service has no chunks in the active generation.'
        })
      }
    }
  } else if (archives.some((a) => a.lifecycleState !== 'DELETED')) {
    totals.missingServices += archives.filter((a) => a.lifecycleState !== 'DELETED').length
    for (const archive of archives.filter((a) => a.lifecycleState !== 'DELETED')) {
      issues.push({
        kind: 'missing',
        serviceRunId: archive.serviceRunId,
        sourceKey: null,
        chunkId: null,
        generationId: null,
        detail: 'No active generation — retained archive has no searchable derivatives.'
      })
    }
  }

  // FTS orphans.
  try {
    sqlite.exec(
      "CREATE VIRTUAL TABLE IF NOT EXISTS archive_chunks_fts USING fts5(chunk_id UNINDEXED, generation_id UNINDEXED, service_run_id UNINDEXED, source_key UNINDEXED, search_text, tokenize = 'porter unicode61')"
    )
    const ftsRows = sqlite
      .prepare('SELECT chunk_id, generation_id, service_run_id, source_key FROM archive_chunks_fts')
      .all() as Array<{
      chunk_id: string
      generation_id: string
      service_run_id: string
      source_key: string
    }>
    totals.ftsRows = ftsRows.length
    for (const row of ftsRows) {
      if (!liveGenIds.has(row.generation_id)) {
        totals.orphanFtsRows += 1
        issues.push({
          kind: 'orphan',
          serviceRunId: row.service_run_id,
          sourceKey: row.source_key as ArchiveSourceKey,
          chunkId: row.chunk_id,
          generationId: row.generation_id,
          detail: 'FTS row points at a generation that no longer exists.'
        })
      }
    }
  } catch {
    // FTS is optional in unit tests — leave orphans at zero.
  }

  return {
    generatedAt: iso(),
    activeGenerationId: active?.id ?? null,
    chunkProfileVersion: ARCHIVE_CHUNK_PROFILE_VERSION,
    profileVersion: ARCHIVE_RETRIEVAL_PROFILE_VERSION,
    totals,
    issues,
    limitations: defaultArchiveEraseLimitations()
  }
}

async function runAudit(requestId: string): Promise<ArchiveMaintenanceStatusRecord> {
  updateStatus(requestId, { progress: { ...emptyMaintenanceProgress(), phase: 'auditing' } })
  const report = buildArchiveIntegrityReport()
  return updateStatus(requestId, {
    status: 'completed',
    completedAt: iso(),
    auditReport: report,
    progress: {
      ...emptyMaintenanceProgress(),
      phase: 'done',
      totalRuns: report.totals.archivedServices,
      processedRuns: report.totals.archivedServices
    }
  })
}

function runReconcile(requestId: string): ArchiveMaintenanceStatusRecord {
  updateStatus(requestId, { progress: { ...emptyMaintenanceProgress(), phase: 'reconciling' } })
  const result = reconcileArchiveIndexOrphans()
  const report = buildArchiveIntegrityReport()
  return updateStatus(requestId, {
    status: 'completed',
    completedAt: iso(),
    auditReport: report,
    errorMessage: null,
    reason: `orphanChunks=${result.orphanChunksDeleted} orphanFts=${result.orphanFtsDeleted} jobsReset=${result.jobsReset}`,
    progress: {
      ...emptyMaintenanceProgress(),
      phase: 'done'
    }
  })
}

/* ---------------------------------------------------------------------- */
/* Rebuild — resumable                                                    */
/* ---------------------------------------------------------------------- */

interface RunPlan {
  serviceRunId: string
  sourceKeys: readonly ArchiveSourceKey[]
  pinnedDeletionGeneration: number
}

function collectRunPlan(
  scope: ArchiveMaintenanceScope | null | undefined,
  kind: ArchiveMaintenanceOpKind
): RunPlan[] {
  const serviceMap = loadActiveArchiveServiceMap()
  const wanted =
    scope?.serviceRunIds && scope.serviceRunIds.length > 0 ? new Set(scope.serviceRunIds) : null
  const sourceKeys: readonly ArchiveSourceKey[] =
    scope?.sourceKeys && scope.sourceKeys.length > 0 ? [...scope.sourceKeys] : ARCHIVE_SOURCE_KEYS
  const plan: RunPlan[] = []
  for (const [serviceRunId, meta] of serviceMap.entries()) {
    if (kind === 'scoped_rebuild' && wanted && !wanted.has(serviceRunId)) continue
    // Never rebuild DELETED / TOMBSTONED archives — their private text is gone.
    if (meta.lifecycleState === 'DELETED' || meta.lifecycleState === 'TOMBSTONED') continue
    if (!meta.mayIndex) continue
    plan.push({
      serviceRunId,
      sourceKeys,
      pinnedDeletionGeneration: meta.deletionGeneration
    })
  }
  return plan.sort((a, b) => a.serviceRunId.localeCompare(b.serviceRunId))
}

async function runRebuild(
  requestId: string,
  kind: 'scoped_rebuild' | 'full_rebuild',
  scope: ArchiveMaintenanceScope | undefined,
  signal: AbortSignal
): Promise<ArchiveMaintenanceStatusRecord> {
  const pinnedModel = ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin
  const plan = collectRunPlan(scope ?? null, kind)
  const totalSources = plan.reduce((acc, run) => acc + run.sourceKeys.length, 0)

  const checkpoint = emptyMaintenanceCheckpoint(
    pinnedModel,
    ARCHIVE_CHUNK_PROFILE_VERSION,
    ARCHIVE_RETRIEVAL_PROFILE_VERSION
  )
  checkpoint.pinnedDeletionGenerations = Object.fromEntries(
    plan.map((run) => [run.serviceRunId, run.pinnedDeletionGeneration])
  )

  updateStatus(requestId, {
    checkpoint,
    progress: {
      ...emptyMaintenanceProgress(),
      phase: 'rebuilding',
      totalRuns: plan.length,
      totalSources
    }
  })

  let processedSources = 0
  let chunksWritten = 0
  let processedRuns = 0

  for (const run of plan) {
    if (signal.aborted) throw new Error('cancelled')
    // Refuse if the archive has been deleted / purged since we planned the run.
    const current = getArchivedService(run.serviceRunId)
    if (
      !current ||
      current.lifecycleState === 'DELETED' ||
      current.lifecycleState === 'TOMBSTONED'
    ) {
      cascadeArchiveSearchIndexesForRun(run.serviceRunId)
      continue
    }
    if (current.deletionGeneration !== run.pinnedDeletionGeneration) {
      // deletionGeneration advanced — pinned checkpoint is stale for this run.
      // Refuse to rebuild it in this pass; a follow-up run will pick up the new generation.
      continue
    }

    for (const sourceKey of run.sourceKeys) {
      if (signal.aborted) throw new Error('cancelled')
      if (shouldYieldArchiveIngest()) {
        updateStatus(requestId, {
          status: 'paused',
          checkpoint: { ...checkpoint, lastError: 'yield_live' }
        })
        return statusByRequest.get(requestId)!
      }

      // Load docs from canonical Epic 38 tables only — never from prior chunk text.
      let documents: ArchiveSourceDocument[] = []
      try {
        documents = await documentLoader(run.serviceRunId, sourceKey)
      } catch (err) {
        checkpoint.lastError = `loader_failed:${sourceKey}:${
          err instanceof Error ? err.message : String(err)
        }`
        continue
      }

      // Recheck deletionGeneration after loading — race with cascade delete.
      const post = getArchivedService(run.serviceRunId)
      if (!post || post.deletionGeneration !== run.pinnedDeletionGeneration) {
        // Purged mid-flight: cascade any orphan chunks and skip.
        cascadeArchiveSearchIndexesForRun(run.serviceRunId)
        continue
      }

      await assertArchiveDiskSpace()

      try {
        const built = await buildArchiveGeneration({
          serviceRunId: run.serviceRunId,
          sourceKey,
          deletionGeneration: run.pinnedDeletionGeneration,
          documents,
          surface: 'archive_workspace',
          modelId: pinnedModel,
          signal
        })

        if (!built.skippedUnchanged) {
          // Assert disk again immediately before activation.
          await assertArchiveDiskSpace()
          updateStatus(requestId, {
            progress: {
              phase: 'activating',
              totalRuns: plan.length,
              totalSources,
              processedRuns,
              processedSources,
              chunksWritten
            }
          })
          activateArchiveGeneration(built.generation.id)
        }
        chunksWritten += built.chunksWritten
        checkpoint.chunksWritten = chunksWritten
      } catch (err) {
        if (err instanceof ArchiveIngestError && err.code === 'CANCELLED') {
          throw new Error('cancelled')
        }
        checkpoint.lastError = err instanceof Error ? err.message : String(err)
        continue
      }

      processedSources += 1
      const perRun = checkpoint.processedSourceKeys[run.serviceRunId] ?? []
      if (!perRun.includes(sourceKey)) perRun.push(sourceKey)
      checkpoint.processedSourceKeys[run.serviceRunId] = perRun

      updateStatus(requestId, {
        checkpoint: { ...checkpoint },
        progress: {
          phase: 'rebuilding',
          totalRuns: plan.length,
          totalSources,
          processedRuns,
          processedSources,
          chunksWritten
        }
      })
    }

    processedRuns += 1
    if (!checkpoint.processedRuns.includes(run.serviceRunId)) {
      checkpoint.processedRuns.push(run.serviceRunId)
    }
    updateStatus(requestId, {
      checkpoint: { ...checkpoint },
      progress: {
        phase: 'rebuilding',
        totalRuns: plan.length,
        totalSources,
        processedRuns,
        processedSources,
        chunksWritten
      }
    })
  }

  // Intentional skips (deleted / deletionGeneration advance) leave lastError null.
  // Loader or build failures that were continued leave lastError set — report failed
  // so the UI does not toast success after a partial rebuild.
  if (checkpoint.lastError) {
    return updateStatus(requestId, {
      status: 'failed',
      completedAt: iso(),
      checkpoint: { ...checkpoint },
      errorMessage: checkpoint.lastError,
      progress: {
        phase: 'done',
        totalRuns: plan.length,
        totalSources,
        processedRuns,
        processedSources,
        chunksWritten
      }
    })
  }

  return updateStatus(requestId, {
    status: 'completed',
    completedAt: iso(),
    checkpoint: { ...checkpoint, lastError: null },
    progress: {
      phase: 'done',
      totalRuns: plan.length,
      totalSources,
      processedRuns,
      processedSources,
      chunksWritten
    }
  })
}

/* ---------------------------------------------------------------------- */
/* Compaction (best-effort VACUUM + WAL checkpoint)                        */
/* ---------------------------------------------------------------------- */

async function runCompact(
  requestId: string,
  minFreeBytes: number
): Promise<ArchiveMaintenanceStatusRecord> {
  updateStatus(requestId, {
    progress: { ...emptyMaintenanceProgress(), phase: 'compacting' }
  })

  const freeBefore = await getArchiveFreeBytes()
  const limitations: readonly ArchiveEraseLimitation[] = defaultArchiveEraseLimitations()

  if (freeBefore < minFreeBytes) {
    const refusal: ArchiveCompactResult = {
      bytesReclaimed: 0,
      walCheckpointed: null,
      vacuumRan: false,
      limitations,
      freeBytesBefore: freeBefore,
      freeBytesAfter: freeBefore,
      refusedReason: `Insufficient free space for VACUUM (need ${minFreeBytes} bytes, have ${freeBefore}).`
    }
    return updateStatus(requestId, {
      status: 'failed',
      completedAt: iso(),
      compactResult: refusal,
      errorMessage: refusal.refusedReason ?? null,
      progress: { ...emptyMaintenanceProgress(), phase: 'done' }
    })
  }

  if (backupGuard()) {
    const refusal: ArchiveCompactResult = {
      bytesReclaimed: 0,
      walCheckpointed: null,
      vacuumRan: false,
      limitations,
      freeBytesBefore: freeBefore,
      freeBytesAfter: freeBefore,
      refusedReason: 'Refused: backup import is holding the database closed.'
    }
    return updateStatus(requestId, {
      status: 'failed',
      completedAt: iso(),
      compactResult: refusal,
      errorMessage: refusal.refusedReason ?? null,
      progress: { ...emptyMaintenanceProgress(), phase: 'done' }
    })
  }

  const sqlite = getSqlite()
  let walCheckpointed: number | null = null
  try {
    const journalRow = sqlite.pragma('journal_mode', { simple: true }) as string | number | null
    const journalMode = typeof journalRow === 'string' ? journalRow.toLowerCase() : ''
    if (journalMode === 'wal') {
      const wal = sqlite.pragma('wal_checkpoint(TRUNCATE)') as
        | Array<{ busy: number; log: number; checkpointed: number }>
        | undefined
      const first = Array.isArray(wal) ? wal[0] : undefined
      walCheckpointed = first?.checkpointed ?? 0
    }
  } catch {
    walCheckpointed = null
  }

  let vacuumRan = false
  let vacuumError: string | null = null
  try {
    sqlite.exec('VACUUM')
    vacuumRan = true
  } catch (err) {
    vacuumError = err instanceof Error ? err.message : String(err)
  }

  const freeAfter = await getArchiveFreeBytes()
  const bytesReclaimed = freeAfter - freeBefore

  const compactResult: ArchiveCompactResult = {
    bytesReclaimed,
    walCheckpointed,
    vacuumRan,
    limitations,
    freeBytesBefore: freeBefore,
    freeBytesAfter: freeAfter,
    refusedReason: vacuumRan ? null : vacuumError
  }

  return updateStatus(requestId, {
    status: vacuumRan ? 'completed' : 'failed',
    completedAt: iso(),
    compactResult,
    errorMessage: vacuumRan ? null : (vacuumError ?? 'VACUUM failed'),
    progress: { ...emptyMaintenanceProgress(), phase: 'done' }
  })
}

/* ---------------------------------------------------------------------- */
/* Test helper — allow the audit path to be reused without running the op */
/* ---------------------------------------------------------------------- */

export function __testAssertArchiveTablesTouched(fn: () => unknown): {
  canonicalMutated: boolean
  result: unknown
} {
  const db = getDb()
  const before = {
    archives: db.select().from(archivedServices).all(),
    chunks: db.select().from(archiveChunks).all(),
    generations: db.select().from(archiveIndexGenerations).all()
  }
  const result = fn()
  const after = {
    archives: db.select().from(archivedServices).all(),
    chunks: db.select().from(archiveChunks).all(),
    generations: db.select().from(archiveIndexGenerations).all()
  }
  const canonicalMutated =
    JSON.stringify(before.archives) !== JSON.stringify(after.archives) ||
    JSON.stringify(before.chunks) !== JSON.stringify(after.chunks) ||
    JSON.stringify(before.generations) !== JSON.stringify(after.generations)
  return { canonicalMutated, result }
}
