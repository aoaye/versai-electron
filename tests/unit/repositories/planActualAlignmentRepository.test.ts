import { eq } from 'drizzle-orm'
import {
  analysisRuns,
  planActualAlignmentVersions,
  servicePlanSnapshots
} from '../../../src/db/schema'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendAlignmentOverride,
  buildAndPersistAlignment,
  capturePlanSnapshot,
  getAlignmentSummary,
  getCurrentAlignment,
  getPlanSnapshot,
  listAlignmentConflicts,
  listAlignmentPairs,
  regenerateAlignment
} from '../../../src/db/repositories/planActualAlignmentRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('planActualAlignmentRepository (VRS-222)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  async function seedEndedRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({
      title: 'Alignment test',
      startSource: 'EXPLICIT',
      planSnapshot: {
        planId: 'plan-1',
        items: [
          {
            id: 'item-song',
            position: 0,
            type: 'song',
            title: 'How Great',
            // Timeline song resourceId is agenda itemId (VRS-221 segmenter).
            linkedResourceId: 'item-song',
            linkedResourceKind: 'song'
          },
          {
            id: 'item-scripture',
            position: 1,
            type: 'scripture',
            title: 'John 3:16',
            linkedResourceId: 'scripture-1',
            linkedResourceKind: 'scripture'
          },
          {
            id: 'item-media',
            position: 2,
            type: 'media',
            title: 'Bumper',
            linkedResourceId: 'media-1',
            linkedResourceKind: 'media'
          }
        ]
      }
    })
    await append(run.id, {
      eventType: 'SONG_STARTED',
      source: 'OPERATOR',
      startMs: 1000,
      payload: {
        payloadVersion: 1,
        itemId: 'item-song',
        title: 'How Great'
      }
    })
    await append(run.id, {
      eventType: 'SONG_ENDED',
      source: 'OPERATOR',
      startMs: 5000,
      payload: {
        payloadVersion: 1,
        itemId: 'item-song'
      }
    })
    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 6000,
      payload: {
        payloadVersion: 1,
        itemId: 'scripture-1',
        itemType: 'scripture',
        title: 'John 3:16'
      }
    })
    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 7000,
      payload: {
        payloadVersion: 1,
        itemId: 'adhoc-1',
        itemType: 'presentation',
        title: 'Spontaneous'
      }
    })
    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 7500,
      payload: {
        payloadVersion: 1,
        itemId: 'media-1',
        itemType: 'media',
        title: 'Bumper'
      }
    })
    await endRun(run.id, new Date('2026-01-01T12:00:10Z'))
    return run
  }

  it('keeps the run-start plan snapshot immutable after later capture attempts', async () => {
    const run = await startRun({
      title: 'Snap',
      startSource: 'EXPLICIT',
      planSnapshot: {
        planId: 'p1',
        items: [
          {
            id: 'a',
            position: 0,
            type: 'song',
            title: 'Original',
            linkedResourceId: 's1',
            linkedResourceKind: 'song'
          }
        ]
      }
    })

    const snap = await getPlanSnapshot(run.id)
    expect(snap?.items).toHaveLength(1)
    expect(snap?.items[0]!.title).toBe('Original')

    await expect(
      capturePlanSnapshot(run.id, {
        planId: 'p1',
        items: [
          {
            id: 'b',
            position: 0,
            type: 'song',
            title: 'Edited later',
            linkedResourceId: 's2',
            linkedResourceKind: 'song'
          }
        ]
      })
    ).rejects.toThrow(/already exists/)

    const again = await getPlanSnapshot(run.id)
    expect(again?.items[0]!.title).toBe('Original')

    const db = getDb()
    const rows = db
      .select()
      .from(servicePlanSnapshots)
      .where(eq(servicePlanSnapshots.serviceRunId, run.id))
      .all()
    expect(rows).toHaveLength(1)
  })

  it('builds alignment from snapshot + timeline without mutating either source', async () => {
    const run = await seedEndedRun()
    await buildAndPersistTimeline(run.id)
    const { alignment, conflicts } = await buildAndPersistAlignment(run.id)
    expect(conflicts).toHaveLength(0)
    expect(alignment.version).toBe(1)
    expect(alignment.pairs.length).toBeGreaterThan(0)

    const matched = alignment.pairs.find((p) => p.plannedItemId === 'item-song')
    expect(matched?.observation).toBe('MATCHED')

    const scripture = alignment.pairs.find((p) => p.plannedItemId === 'item-scripture')
    expect(scripture?.observation).toBe('MATCHED')

    // media/other are not attached by the timeline segmenter; event merge must still surface them
    const media = alignment.pairs.find((p) => p.plannedItemId === 'item-media')
    expect(media?.observation).toBe('MATCHED')

    const added = alignment.pairs.find((p) => p.observation === 'ADDED')
    expect(added).toBeDefined()

    const summary = await getAlignmentSummary(run.id)
    expect(summary?.matchedCount).toBeGreaterThanOrEqual(2)
    expect(summary?.addedCount).toBeGreaterThanOrEqual(1)

    const page = await listAlignmentPairs(alignment.id, { limit: 1 })
    expect(page).toHaveLength(1)
  })

  it('supports ad-hoc no-plan runs with actual-only results', async () => {
    const run = await startRun({ title: 'Adhoc', startSource: 'FIRST_LIVE' })
    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 1000,
      payload: {
        payloadVersion: 1,
        itemId: 'x1',
        itemType: 'media',
        title: 'Clip'
      }
    })
    await endRun(run.id)
    const { alignment } = await buildAndPersistAlignment(run.id)
    expect(alignment.pairs.every((p) => p.observation === 'ADDED' || p.plannedItemId == null)).toBe(
      true
    )
    expect(alignment.pairs.some((p) => p.observation === 'ADDED')).toBe(true)
  })

  it('records analysis_runs when recordAnalysisRun is enabled', async () => {
    const run = await seedEndedRun()
    await buildAndPersistTimeline(run.id)
    const { alignment } = await buildAndPersistAlignment(run.id, { recordAnalysisRun: true })
    expect(alignment.analysisRunId).not.toBeNull()

    const db = getDb()
    const row = db
      .select()
      .from(analysisRuns)
      .where(eq(analysisRuns.id, alignment.analysisRunId!))
      .get()
    expect(row?.status).toBe('COMPLETE')
    expect(row?.taskId).toBe('plan-actual-alignment')
  })

  it('appends overrides and regenerates with stale-pair conflicts', async () => {
    const run = await seedEndedRun()
    await buildAndPersistTimeline(run.id)
    const { alignment } = await buildAndPersistAlignment(run.id)
    const matched = alignment.pairs.find((p) => p.observation === 'MATCHED')!
    const skipped = alignment.pairs.find(
      (p) => p.observation === 'SKIPPED' || p.observation === 'UNRESOLVED'
    )

    await appendAlignmentOverride(run.id, {
      kind: 'confirm',
      targetPairIds: [matched.id]
    })
    await appendAlignmentOverride(run.id, {
      kind: 'unlink',
      targetPairIds: ['stale-pair-id']
    })
    void skipped

    const { alignment: next, conflicts } = await regenerateAlignment(run.id)
    expect(next.version).toBe(2)
    expect(conflicts.some((c) => c.kind === 'stale_pair')).toBe(true)

    const stored = await listAlignmentConflicts(next.id)
    expect(stored.some((c) => c.kind === 'stale_pair')).toBe(true)

    const current = await getCurrentAlignment(run.id)
    expect(current?.version).toBe(2)

    const db = getDb()
    const versions = db
      .select()
      .from(planActualAlignmentVersions)
      .where(eq(planActualAlignmentVersions.serviceRunId, run.id))
      .all()
    expect(versions.filter((v) => v.status === 'CURRENT')).toHaveLength(1)
    expect(versions.filter((v) => v.status === 'SUPERSEDED')).toHaveLength(1)
  })
})
