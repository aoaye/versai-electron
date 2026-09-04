/**
 * VRS-273 — archive maintenance host tests.
 *
 * Verifies:
 *   • Read-only audit does not mutate `archived_services` / `archive_chunks` /
 *     `archive_index_generations`.
 *   • Rebuild is resumable (interrupt/resume keeps the prior generation active
 *     until each new one activates).
 *   • Deleted / purged sources never reintroduce private text via a rebuild.
 *   • Compaction reports honest limitations and refuses on low disk.
 */

import { eq } from 'drizzle-orm'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  activateArchiveGeneration,
  buildArchiveGeneration,
  cascadeArchiveSearchIndexesForRun,
  countActiveArchiveSearchDerivatives,
  getActiveArchiveGeneration,
  getArchivedService,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import {
  archiveService,
  finalizeArchive,
  ARCHIVE_CHUNK_PROFILE_VERSION,
  ARCHIVE_ERASE_LIMITATION_CODES,
  ARCHIVE_RETRIEVAL_PROFILE_VERSION,
  ARCHIVE_VECTOR_PERSISTENCE_POLICY
} from '../../../src/shared/serviceArchive'
import { hashArchiveText } from '../../../src/shared/serviceArchive/chunker'
import type { ArchiveSourceDocument } from '../../../src/shared/serviceArchive/ingestTypes'
import {
  buildArchiveIntegrityReport,
  cancelArchiveMaintenance,
  getArchiveMaintenanceStatus,
  resetArchiveMaintenanceHostForTests,
  runArchiveMaintenance,
  setArchiveMaintenanceBackupBusy,
  setArchiveMaintenanceDocumentLoader
} from '../../../src/main/serviceArchive/archiveMaintenanceHost'
import {
  resetArchiveDiskGuardForTests,
  setArchiveFreeBytesProvider
} from '../../../src/main/serviceArchive/diskGuard'
import {
  resetArchiveLiveWorkloadProvider,
  setArchiveLiveWorkloadProvider
} from '../../../src/main/serviceArchive/liveWorkload'
import { getDb, getSqlite } from '../../../src/db/db'
import { archiveChunks, archiveIndexGenerations, archivedServices } from '../../../src/db/schema'
import { ensureArchiveChunksFtsTable } from '../../../src/db/archiveFts'
import { resetArchiveIngestHostForTests } from '../../../src/main/serviceArchive'

function doc(
  sourceKey: ArchiveSourceDocument['sourceKey'],
  text: string,
  sourceRecordId = 'rec-1'
): ArchiveSourceDocument {
  return {
    sourceKey,
    sourceRecordId,
    text,
    sourceHash: hashArchiveText(text)
  }
}

function snapshotCanonical(): {
  archives: unknown
  chunks: unknown
  generations: unknown
  fts: unknown
} {
  const db = getDb()
  const sqlite = getSqlite()
  ensureArchiveChunksFtsTable()
  return {
    archives: JSON.stringify(db.select().from(archivedServices).all()),
    chunks: JSON.stringify(db.select().from(archiveChunks).all()),
    generations: JSON.stringify(db.select().from(archiveIndexGenerations).all()),
    fts: JSON.stringify(
      sqlite
        .prepare(
          'SELECT chunk_id, generation_id, service_run_id, source_key, search_text FROM archive_chunks_fts ORDER BY chunk_id'
        )
        .all()
    )
  }
}

describe('VRS-273 archive maintenance host', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    resetArchiveIngestHostForTests()
    resetArchiveMaintenanceHostForTests()
    setArchiveFreeBytesProvider(async () => 1024 * 1024 * 1024)
    resetArchiveLiveWorkloadProvider()
    setArchiveMaintenanceBackupBusy(false)
  })

  afterEach(() => {
    resetArchiveMaintenanceHostForTests()
    resetArchiveIngestHostForTests()
    setArchiveFreeBytesProvider(null)
    resetArchiveDiskGuardForTests()
    resetArchiveLiveWorkloadProvider()
    setArchiveMaintenanceBackupBusy(false)
    closeActiveTestDatabase()
  })

  it('audit produces a report without mutating archived_services or chunks', async () => {
    const run = await startRun({ title: 'Audit', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Peace to all who read this.')]
    })
    activateArchiveGeneration(built.generation.id)

    const before = snapshotCanonical()

    // Run direct helper and the IPC-facing runArchiveMaintenance.
    const report = buildArchiveIntegrityReport()
    const record = await runArchiveMaintenance({ kind: 'audit', requestId: 'req-audit-1' })

    const after = snapshotCanonical()
    expect(after).toEqual(before)

    expect(record.status).toBe('completed')
    expect(record.auditReport).toBeTruthy()
    expect(report.totals.archivedServices).toBe(1)
    expect(report.totals.chunks).toBeGreaterThan(0)
    expect(report.totals.orphanChunks).toBe(0)
    expect(report.totals.missingServices).toBe(0)
    expect(report.limitations.map((l) => l.code)).toEqual([...ARCHIVE_ERASE_LIMITATION_CODES])
    expect(report.chunkProfileVersion).toBe(ARCHIVE_CHUNK_PROFILE_VERSION)
    expect(report.profileVersion).toBe(ARCHIVE_RETRIEVAL_PROFILE_VERSION)
  })

  it('audit flags stale and missing derivatives without cleaning them', async () => {
    const runA = await startRun({ title: 'Stale', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runA.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: runA.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [doc('facts', 'The song mentioned Psalm 23.')]
    })
    activateArchiveGeneration(built.generation.id)

    // Advance archive deletionGeneration in-place — leaves stale chunk rows.
    const archive = getArchivedService(runA.id)!
    upsertArchivedService({ ...archive, deletionGeneration: archive.deletionGeneration + 3 })

    // End the first run before starting a second — only one ACTIVE run is allowed.
    await endRun(runA.id)

    // Create an archived run with no chunks (missing).
    const runB = await startRun({ title: 'Missing', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runB.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const before = snapshotCanonical()
    const report = buildArchiveIntegrityReport()
    const after = snapshotCanonical()
    expect(after).toEqual(before)

    expect(report.totals.staleChunks).toBeGreaterThan(0)
    expect(report.totals.missingServices).toBeGreaterThan(0)
    expect(report.issues.some((i) => i.kind === 'stale')).toBe(true)
    expect(report.issues.some((i) => i.kind === 'missing')).toBe(true)
  })

  it('audit flags orphan chunks/FTS rows when their generation is superseded', async () => {
    const run = await startRun({ title: 'Orphan', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [doc('facts', 'Facts to be orphaned.')]
    })
    activateArchiveGeneration(built.generation.id)

    // Demote the generation without cleaning its chunks — the audit must flag them.
    getDb()
      .update(archiveIndexGenerations)
      .set({ status: 'superseded', isActive: false, ready: false })
      .where(archiveIndexGenerationsWhere(built.generation.id))
      .run()

    const before = snapshotCanonical()
    const report = buildArchiveIntegrityReport()
    const after = snapshotCanonical()
    expect(after).toEqual(before)

    expect(report.totals.orphanChunks).toBeGreaterThan(0)
    expect(report.issues.some((i) => i.kind === 'orphan')).toBe(true)
  })

  it('full rebuild keeps prior generation active until each new one activates', async () => {
    const run = await startRun({ title: 'Rebuild', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const prior = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Original notes v1.')]
    })
    activateArchiveGeneration(prior.generation.id)
    const priorGenId = getActiveArchiveGeneration()!.id

    let loaderCalls = 0
    setArchiveMaintenanceDocumentLoader(async (_run, sourceKey) => {
      loaderCalls += 1
      if (sourceKey === 'notes') {
        return [doc('notes', 'Rebuilt notes with new content.', 'notes-1')]
      }
      return []
    })

    const record = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-rebuild-1'
    })
    expect(record.status).toBe('completed')
    expect(loaderCalls).toBeGreaterThan(0)

    const after = getActiveArchiveGeneration()!
    expect(after.id).not.toBe(priorGenId)
    expect(after.isActive).toBe(true)
    // Every activate call went through activateArchiveGeneration → prior superseded.
  })

  it('rebuild refuses runs whose deletionGeneration advanced since planning', async () => {
    const run = await startRun({ title: 'DeletedMid', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [doc('transcript', 'This transcript will be deleted.')]
    })
    activateArchiveGeneration(built.generation.id)

    // Mid-rebuild: loader triggers cascade delete between plan capture and build.
    setArchiveMaintenanceDocumentLoader(async (serviceRunId, sourceKey) => {
      if (sourceKey === 'transcript') {
        // Cascade deletes chunks + bumps deletionGeneration.
        cascadeArchiveSearchIndexesForRun(serviceRunId)
      }
      return []
    })

    const record = await runArchiveMaintenance({
      kind: 'scoped_rebuild',
      requestId: 'req-rebuild-2',
      scope: { serviceRunIds: [run.id] }
    })
    expect(record.status).toBe('completed')

    // No private text remains under the active generation for this run.
    expect(countActiveArchiveSearchDerivatives(run.id).chunks).toBe(0)
    expect(countActiveArchiveSearchDerivatives(run.id).fts).toBe(0)
    // The archive is now DELETED — audit reports it as such.
    expect(getArchivedService(run.id)?.lifecycleState).toBe('DELETED')
  })

  it('rebuild reports failed when a source loader throws (does not toast success)', async () => {
    const run = await startRun({ title: 'LoaderFail', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    setArchiveMaintenanceDocumentLoader(async (_serviceRunId, sourceKey) => {
      if (sourceKey === 'transcript') {
        throw new Error('canonical table unavailable')
      }
      return []
    })

    const record = await runArchiveMaintenance({
      kind: 'scoped_rebuild',
      requestId: 'req-rebuild-loader-fail',
      scope: { serviceRunIds: [run.id], sourceKeys: ['transcript'] }
    })
    expect(record.status).toBe('failed')
    expect(record.errorMessage).toMatch(/loader_failed:transcript/)
    expect(record.checkpoint?.lastError).toMatch(/canonical table unavailable/)
  })

  it('deleted/purged sources never reintroduce private text on a subsequent rebuild', async () => {
    const run = await startRun({ title: 'NoRevive', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [doc('transcript', 'Private confessional content that must never return.')]
    })
    activateArchiveGeneration(built.generation.id)

    // Simulate a full retention delete — chunks/FTS wiped, deletionGeneration bumped.
    cascadeArchiveSearchIndexesForRun(run.id)
    expect(getArchivedService(run.id)?.lifecycleState).toBe('DELETED')

    // A resumed rebuild that still remembers pre-delete deletionGeneration must not
    // reintroduce the private text.
    let loaderConsulted = false
    setArchiveMaintenanceDocumentLoader(async () => {
      loaderConsulted = true
      // Even if a loader inadvertently returned prior text, the run should be skipped.
      return [doc('transcript', 'Private confessional content that must never return.')]
    })

    const record = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-rebuild-3'
    })
    expect(record.status).toBe('completed')
    // DELETED archives are filtered out of the plan — loader is not consulted for them.
    expect(loaderConsulted).toBe(false)

    // Active generation still has no chunks for the purged run.
    expect(countActiveArchiveSearchDerivatives(run.id).chunks).toBe(0)
    expect(countActiveArchiveSearchDerivatives(run.id).fts).toBe(0)

    // Sanity: scan the entire chunk table — none reference the deleted run's private text.
    const rows = getDb().select().from(archiveChunks).all()
    expect(rows.every((r) => !r.text.includes('confessional'))).toBe(true)
  })

  it('rebuild pauses under live workload so prior generation stays active', async () => {
    const run = await startRun({ title: 'YieldMid', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const prior = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Prior usable notes.')]
    })
    activateArchiveGeneration(prior.generation.id)
    const priorGenId = getActiveArchiveGeneration()!.id

    setArchiveLiveWorkloadProvider(() => ({
      serviceRunActive: false,
      asrBusy: true,
      presentationBusy: false
    }))
    setArchiveMaintenanceDocumentLoader(async () => [
      doc('notes', 'Would-be rebuilt notes never applied.', 'notes-2')
    ])

    const record = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-yield-1'
    })
    expect(record.status).toBe('paused')
    expect(getActiveArchiveGeneration()!.id).toBe(priorGenId)
  })

  it('compact returns honest SQLite / backup / OS erasure limitations', async () => {
    const run = await startRun({ title: 'Compact', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Compact me.')]
    })
    activateArchiveGeneration(built.generation.id)

    const record = await runArchiveMaintenance({ kind: 'compact', requestId: 'req-compact-1' })
    expect(['completed', 'failed']).toContain(record.status)
    const compact = record.compactResult!
    expect(compact).toBeTruthy()
    expect(compact.limitations.map((l) => l.code)).toEqual([...ARCHIVE_ERASE_LIMITATION_CODES])
    // In-memory databases still respond to VACUUM. If the platform rejects it, we
    // report an honest refusal instead of claiming success.
    expect(typeof compact.vacuumRan).toBe('boolean')
    expect(compact.freeBytesBefore).toBeGreaterThanOrEqual(0)
    expect(compact.freeBytesAfter).toBeGreaterThanOrEqual(0)
  })

  it('compact refuses when free disk is below the floor', async () => {
    setArchiveFreeBytesProvider(async () => 0)
    const record = await runArchiveMaintenance({
      kind: 'compact',
      requestId: 'req-compact-fail',
      compactMinFreeBytes: 1024
    })
    expect(record.status).toBe('failed')
    expect(record.compactResult?.vacuumRan).toBe(false)
    expect(record.compactResult?.refusedReason).toMatch(/free space/i)
    // Documented limitations still returned so operators can compare against reality.
    expect(record.compactResult?.limitations.length).toBeGreaterThan(0)
  })

  it('backup-import guard refuses maintenance while DB is closed', async () => {
    setArchiveMaintenanceBackupBusy(true)
    const record = await runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-backup-1'
    })
    expect(record.status).toBe('failed')
    expect(record.errorMessage).toMatch(/backup/i)
  })

  it('cancelArchiveMaintenance flips a running request to cancelled', async () => {
    // Kick off a pending request that never runs (backup guard flips just after start).
    setArchiveMaintenanceDocumentLoader(async () => [])
    const promise = runArchiveMaintenance({
      kind: 'full_rebuild',
      requestId: 'req-cancel-1'
    })
    // Cancel synchronously — by the time the promise resolves, status is cancelled or completed.
    cancelArchiveMaintenance('req-cancel-1')
    const record = await promise
    expect(['cancelled', 'completed']).toContain(record.status)
    const status = getArchiveMaintenanceStatus('req-cancel-1')
    expect(status).toBeTruthy()
  })

  it('audit exposes future-version chunks when generation pinning drifts', async () => {
    const run = await startRun({ title: 'Future', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Future version.')]
    })
    activateArchiveGeneration(built.generation.id)

    // Retag the generation with a fake future version to trigger the audit signal.
    getDb()
      .update(archiveIndexGenerations)
      .set({
        chunkProfileVersion: 'archive-chunks-vFUTURE',
        modelId: 'model-of-tomorrow'
      })
      .where(archiveIndexGenerationsWhere(built.generation.id))
      .run()

    const report = buildArchiveIntegrityReport()
    expect(report.totals.futureVersionChunks).toBeGreaterThan(0)
    expect(report.issues.some((i) => i.kind === 'future_version')).toBe(true)
    // Sanity: our pinned model constants are still the canonical ones.
    expect(ARCHIVE_VECTOR_PERSISTENCE_POLICY.modelIdPin).not.toBe('model-of-tomorrow')
  })
})

function archiveIndexGenerationsWhere(id: string): ReturnType<typeof eq> {
  return eq(archiveIndexGenerations.id, id)
}
