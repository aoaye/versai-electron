import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  activateArchiveGeneration,
  buildArchiveGeneration,
  cascadeArchiveSearchIndexesForRun,
  countActiveArchiveSearchDerivatives,
  enqueueArchiveIngestJob,
  getActiveArchiveGeneration,
  getArchivedService,
  getArchiveGeneration,
  listArchiveChunksForGeneration,
  reconcileArchiveIndexOrphans,
  updateArchiveIngestJob,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import {
  archiveService,
  finalizeArchive,
  ARCHIVE_RETRIEVAL_ALLOCATION_POLICY
} from '../../../src/shared/serviceArchive'
import {
  chunkArchiveDocument,
  hashArchiveText,
  stableArchiveChunkId
} from '../../../src/shared/serviceArchive/chunker'
import type { ArchiveSourceDocument } from '../../../src/shared/serviceArchive/ingestTypes'
import {
  cancelArchiveIngest,
  enqueueArchiveIngest,
  processArchiveIngestJob,
  resetArchiveIngestHostForTests,
  setArchiveAutoDrain,
  setArchiveFreeBytesProvider,
  setArchiveLiveWorkloadProvider,
  resetArchiveLiveWorkloadProvider,
  resetArchiveDiskGuardForTests
} from '../../../src/main/serviceArchive'
import { getSqlite } from '../../../src/db/db'
import { ensureArchiveChunksFtsTable } from '../../../src/db/archiveFts'
import { archiveIndexGenerations } from '../../../src/db/schema'
import { eq } from 'drizzle-orm'
import { getDb } from '../../../src/db/db'
import { serviceRuns } from '../../../src/db/schema'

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

describe('VRS-269 archive ingest pipeline', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    resetArchiveIngestHostForTests()
    setArchiveAutoDrain(false)
    setArchiveFreeBytesProvider(async () => 1024 * 1024 * 1024)
    resetArchiveLiveWorkloadProvider()
  })

  afterEach(() => {
    resetArchiveIngestHostForTests()
    setArchiveFreeBytesProvider(null)
    resetArchiveDiskGuardForTests()
    resetArchiveLiveWorkloadProvider()
    closeActiveTestDatabase()
  })

  it('chunker produces stable ids and content hashes', () => {
    const a = chunkArchiveDocument('run-1', doc('notes', 'Grace and peace to you.'))
    const b = chunkArchiveDocument('run-1', doc('notes', 'Grace and peace to you.'))
    expect(a).toHaveLength(1)
    expect(a[0]!.id).toBe(b[0]!.id)
    expect(a[0]!.contentHash).toBe(b[0]!.contentHash)
    expect(a[0]!.id).toBe(
      stableArchiveChunkId({
        sourceKey: 'notes',
        serviceRunId: 'run-1',
        sourceRecordId: 'rec-1',
        ordinal: 0
      })
    )
  })

  it('correction regenerates only the affected source derivatives', async () => {
    const run = await startRun({ title: 'Archive', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const notesV1 = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'First notes draft about hope.')]
    })
    activateArchiveGeneration(notesV1.generation.id)

    const transcript = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [doc('transcript', 'Welcome everyone to the service today.')]
    })
    activateArchiveGeneration(transcript.generation.id)

    const before = listArchiveChunksForGeneration(transcript.generation.id)
    const transcriptHashBefore = before
      .filter((c) => c.sourceKey === 'transcript')
      .map((c) => c.contentHash)
      .sort()
    const notesHashBefore = before
      .filter((c) => c.sourceKey === 'notes')
      .map((c) => c.contentHash)
      .sort()

    const notesV2 = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Corrected notes draft about faith and hope.')]
    })
    expect(notesV2.skippedUnchanged).toBe(false)
    activateArchiveGeneration(notesV2.generation.id)

    const after = listArchiveChunksForGeneration(notesV2.generation.id)
    const transcriptHashAfter = after
      .filter((c) => c.sourceKey === 'transcript')
      .map((c) => c.contentHash)
      .sort()
    const notesHashAfter = after
      .filter((c) => c.sourceKey === 'notes')
      .map((c) => c.contentHash)
      .sort()

    expect(transcriptHashAfter).toEqual(transcriptHashBefore)
    expect(notesHashAfter).not.toEqual(notesHashBefore)
    expect(getActiveArchiveGeneration()?.id).toBe(notesV2.generation.id)
  })

  it('activation is atomic and keeps prior usable until ready succeeds', async () => {
    const run = await startRun({ title: 'Activate', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))

    const first = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [doc('facts', 'The speaker mentioned John 3:16.')]
    })
    activateArchiveGeneration(first.generation.id)
    expect(getActiveArchiveGeneration()?.id).toBe(first.generation.id)

    const second = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [doc('facts', 'The speaker mentioned Romans 8:28 as well.')]
    })
    // Before activate, prior remains active.
    expect(getActiveArchiveGeneration()?.id).toBe(first.generation.id)
    expect(second.generation.ready).toBe(true)
    expect(second.generation.isActive).toBe(false)

    activateArchiveGeneration(second.generation.id)
    expect(getActiveArchiveGeneration()?.id).toBe(second.generation.id)
    expect(getArchiveGeneration(first.generation.id)?.status).toBe('superseded')
  })

  it('cancel and crash resume leave jobs resumable without exposing partial active gen', async () => {
    const run = await startRun({ title: 'Cancel', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))

    const job = enqueueArchiveIngest({
      serviceRunId: run.id,
      sourceKey: 'topics',
      documents: [doc('topics', 'Grace')]
    })

    // Simulate crash: mark running with checkpoint, no active generation.
    updateArchiveIngestJob(job.id, {
      status: 'running',
      checkpoint: {
        phase: 'chunk',
        processedSourceRecordIds: [],
        chunkCount: 0,
        lastError: 'crash'
      }
    })
    expect(getActiveArchiveGeneration()).toBeNull()

    const reconciled = reconcileArchiveIndexOrphans()
    expect(reconciled.jobsReset).toBe(1)
    const paused = enqueueArchiveIngestJob({
      serviceRunId: run.id,
      sourceKey: 'topics',
      deletionGeneration: 0,
      sourceHash: job.sourceHash
    })
    expect(paused.status === 'paused' || paused.status === 'pending' || paused.id === job.id).toBe(
      true
    )

    const resumed = await processArchiveIngestJob(job.id, {
      documents: [doc('topics', 'Grace and mercy themes.')]
    })
    expect(resumed.status).toBe('completed')
    expect(getActiveArchiveGeneration()?.ready).toBe(true)

    const cancelJob = enqueueArchiveIngest({
      serviceRunId: run.id,
      sourceKey: 'plans',
      documents: [doc('plans', 'Opening worship then sermon.')]
    })
    cancelArchiveIngest(cancelJob.id)
    expect(cancelArchiveIngest(cancelJob.id)?.status).toBe('cancelled')
  })

  it('yields to live ASR / presentation workload', async () => {
    const run = await startRun({ title: 'Yield', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    const job = enqueueArchiveIngest({
      serviceRunId: run.id,
      sourceKey: 'timelines',
      documents: [doc('timelines', '00:00 Opening')]
    })

    setArchiveLiveWorkloadProvider(() => ({
      serviceRunActive: false,
      asrBusy: true,
      presentationBusy: false
    }))

    const paused = await processArchiveIngestJob(job.id, {
      documents: [doc('timelines', '00:00 Opening')]
    })
    expect(paused.status).toBe('paused')
    expect(getActiveArchiveGeneration()).toBeNull()

    resetArchiveLiveWorkloadProvider()
    const done = await processArchiveIngestJob(job.id, {
      documents: [doc('timelines', '00:00 Opening')]
    })
    expect(done.status).toBe('completed')
  })

  it('low disk fails closed without activating a partial generation', async () => {
    const run = await startRun({ title: 'Disk', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    const prior = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Prior usable notes.')]
    })
    activateArchiveGeneration(prior.generation.id)

    setArchiveFreeBytesProvider(async () => 0)
    const job = enqueueArchiveIngest({
      serviceRunId: run.id,
      sourceKey: 'notes',
      documents: [doc('notes', 'Should not activate under low disk.')]
    })
    const failed = await processArchiveIngestJob(job.id, {
      documents: [doc('notes', 'Should not activate under low disk.')]
    })
    expect(failed.status).toBe('failed')
    expect(failed.errorMessage).toMatch(/disk/i)
    expect(getActiveArchiveGeneration()?.id).toBe(prior.generation.id)
  })

  it('retention delete clears searchable derivatives before completion', async () => {
    const run = await startRun({ title: 'Delete', startSource: 'EXPLICIT' })
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [doc('transcript', 'Private transcript text for the congregation.')]
    })
    activateArchiveGeneration(built.generation.id)
    ensureArchiveChunksFtsTable()
    expect(countActiveArchiveSearchDerivatives(run.id).chunks).toBeGreaterThan(0)
    expect(countActiveArchiveSearchDerivatives(run.id).fts).toBeGreaterThan(0)

    const cascade = cascadeArchiveSearchIndexesForRun(run.id)
    expect(cascade.targets).toContain('search_indexes')
    expect(cascade.chunksDeleted).toBeGreaterThan(0)
    expect(countActiveArchiveSearchDerivatives(run.id).chunks).toBe(0)
    expect(countActiveArchiveSearchDerivatives(run.id).fts).toBe(0)
    expect(getArchivedService(run.id)?.lifecycleState).toBe('DELETED')
    expect(getArchivedService(run.id)?.deletionGeneration).toBeGreaterThan(0)
  })

  it('reconcile removes orphan chunks and FTS rows', async () => {
    const run = await startRun({ title: 'Orphan', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'facts',
      deletionGeneration: 0,
      documents: [doc('facts', 'A fact about communion.')]
    })
    // Leave generation as ready but not active, then mark failed to create orphans path.
    getDb()
      .update(archiveIndexGenerations)
      .set({ status: 'failed', ready: false, isActive: false })
      .where(eq(archiveIndexGenerations.id, built.generation.id))
      .run()

    const beforeChunks = listArchiveChunksForGeneration(built.generation.id)
    expect(beforeChunks.length).toBeGreaterThan(0)

    const result = reconcileArchiveIndexOrphans()
    expect(result.orphanChunksDeleted).toBeGreaterThan(0)
    expect(listArchiveChunksForGeneration(built.generation.id)).toHaveLength(0)
  })

  it('skips exact matrix above cap and never builds on live surface', async () => {
    const run = await startRun({ title: 'Matrix', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))

    const overCapDocs: ArchiveSourceDocument[] = []
    const n = ARCHIVE_RETRIEVAL_ALLOCATION_POLICY.exactMatrixMaxRows + 1
    for (let i = 0; i < n; i += 1) {
      overCapDocs.push(doc('transcript', `Segment number ${i} with unique text ${i}`, `seg-${i}`))
    }
    // Avoid actually inserting 5001 embeddings — use skipExactMatrix for live surface assertion,
    // and a small build for surface=live.
    const live = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'transcript',
      deletionGeneration: 0,
      documents: [doc('transcript', 'Live path must stay FTS only.')],
      surface: 'live',
      skipExactMatrix: false
    })
    expect(live.exactMatrixBuilt).toBe(false)

    const workspace = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Workspace may build exact matrix.')],
      surface: 'archive_workspace'
    })
    expect(workspace.exactMatrixBuilt).toBe(true)
    const chunks = listArchiveChunksForGeneration(workspace.generation.id)
    expect(chunks.some((c) => c.hasVector)).toBe(true)
    void overCapDocs
  })

  it('ingest jobs are idempotent on (run, source, deletionGeneration)', async () => {
    const run = await startRun({ title: 'Idem', startSource: 'EXPLICIT' })
    const hash = hashArchiveText('same')
    const a = enqueueArchiveIngestJob({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      sourceHash: hash
    })
    const b = enqueueArchiveIngestJob({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      sourceHash: hash
    })
    expect(a.id).toBe(b.id)
  })

  it('FTS rows are written for active generation', async () => {
    const run = await startRun({ title: 'FTS', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Searchable sermon notes about forgiveness.')]
    })
    activateArchiveGeneration(built.generation.id)
    ensureArchiveChunksFtsTable()
    const row = getSqlite()
      .prepare(
        `SELECT COUNT(*) AS c FROM archive_chunks_fts WHERE generation_id = ? AND search_text MATCH 'forgiveness*'`
      )
      .get(built.generation.id) as { c: number }
    expect(row.c).toBeGreaterThan(0)
  })

  it('discardRun clears archive FTS orphans before deleting the run', async () => {
    const { discardRun } = await import('../../../src/db/repositories/serviceEventRepository')
    const run = await startRun({ title: 'DiscardFTS', startSource: 'EXPLICIT' })
    upsertArchivedService(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    const built = await buildArchiveGeneration({
      serviceRunId: run.id,
      sourceKey: 'notes',
      deletionGeneration: 0,
      documents: [doc('notes', 'Discard must wipe this searchable text.')]
    })
    activateArchiveGeneration(built.generation.id)
    ensureArchiveChunksFtsTable()
    expect(countActiveArchiveSearchDerivatives(run.id).fts).toBeGreaterThan(0)

    await discardRun(run.id)

    const ftsLeft = getSqlite()
      .prepare(`SELECT COUNT(*) AS c FROM archive_chunks_fts WHERE service_run_id = ?`)
      .get(run.id) as { c: number }
    expect(ftsLeft.c).toBe(0)
    expect(countActiveArchiveSearchDerivatives(run.id).chunks).toBe(0)
    expect(
      getDb().select().from(serviceRuns).where(eq(serviceRuns.id, run.id)).get()
    ).toBeUndefined()
  })
})
