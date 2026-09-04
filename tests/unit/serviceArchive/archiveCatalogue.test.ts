/**
 * VRS-271 — Thin catalogue projection for the Archive workspace browse list.
 */

import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  getArchivedServiceSummary,
  listArchivedServiceSummaries,
  upsertArchivedService
} from '../../../src/db/repositories/serviceArchiveRepository'
import {
  archiveService,
  finalizeArchive,
  tombstoneArchive,
  deleteArchive
} from '../../../src/shared/serviceArchive'

describe('archived service catalogue projection (VRS-271)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('projects run title, dates, retention, and lifecycle from source tables', async () => {
    const run = await startRun({ title: 'Sunday Morning', startSource: 'EXPLICIT' })
    await endRun(run.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const summaries = listArchivedServiceSummaries()
    expect(summaries).toHaveLength(1)
    const summary = summaries[0]!
    expect(summary.serviceRunId).toBe(run.id)
    expect(summary.title).toBe('Sunday Morning')
    expect(summary.retentionMode).toBe('SAVE_LOCAL')
    expect(summary.allowsDurableArchive).toBe(true)
    expect(summary.lifecycleState).toBe('FINALIZED')
    expect(summary.startedAt).not.toBeNull()
    expect(summary.endedAt).not.toBeNull()
    expect(summary.runStatus).toBe('ENDED')
  })

  it('orders by service startedAt DESC and hides DELETED runs by default', async () => {
    const runA = await startRun({
      title: 'Earlier',
      startSource: 'EXPLICIT',
      startedAt: new Date('2026-01-01T10:00:00Z')
    })
    await endRun(runA.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: runA.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const runB = await startRun({
      title: 'Later',
      startSource: 'EXPLICIT',
      startedAt: new Date('2026-02-01T10:00:00Z')
    })
    await endRun(runB.id)
    const finalizedB = finalizeArchive(
      archiveService({ serviceRunId: runB.id, retentionMode: 'SAVE_LOCAL' })
    )
    upsertArchivedService(finalizedB)

    // Delete run B — the row is DELETED with no tombstone; hidden by default.
    upsertArchivedService(deleteArchive(finalizedB))

    const defaultSummaries = listArchivedServiceSummaries()
    expect(defaultSummaries.map((s) => s.serviceRunId)).toEqual([runA.id])

    const includeDeleted = listArchivedServiceSummaries({ includeDeleted: true })
    expect(includeDeleted.map((s) => s.serviceRunId)).toEqual([runB.id, runA.id])
  })

  it('surfaces TOMBSTONED archives with tombstonedAt for honest UI chrome', async () => {
    const run = await startRun({ title: 'Tombstoned', startSource: 'EXPLICIT' })
    await endRun(run.id)
    const finalized = finalizeArchive(
      archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' })
    )
    upsertArchivedService(finalized)
    upsertArchivedService(tombstoneArchive(finalized, { reason: 'operator request' }))

    const summaries = listArchivedServiceSummaries()
    expect(summaries).toHaveLength(1)
    expect(summaries[0]!.lifecycleState).toBe('TOMBSTONED')
    expect(summaries[0]!.tombstonedAt).toBeTruthy()
  })

  it('getArchivedServiceSummary returns aggregate plus summary or null when missing', async () => {
    const run = await startRun({ title: 'Detail', startSource: 'EXPLICIT' })
    await endRun(run.id)
    upsertArchivedService(
      finalizeArchive(archiveService({ serviceRunId: run.id, retentionMode: 'SAVE_LOCAL' }))
    )

    const detail = getArchivedServiceSummary(run.id)
    expect(detail).not.toBeNull()
    expect(detail!.archive.serviceRunId).toBe(run.id)
    expect(detail!.summary.title).toBe('Detail')

    expect(getArchivedServiceSummary('missing-run')).toBeNull()
  })
})
