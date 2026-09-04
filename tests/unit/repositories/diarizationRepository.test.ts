/**
 * VRS-276 — diarization repository: versioning (CURRENT/SUPERSEDED), reviewer
 * preserve/stale on rerun, cascade on service run delete.
 */

import { and, eq } from 'drizzle-orm'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { discardRun, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  closeOpenDiarizationRunsForInterruptedRuns,
  completeDiarizationRun,
  getLatestDiarizationRun,
  listDiarizationRunsForService,
  listReviewerTurnsForCurrentRun,
  listTurnsForRun,
  listUnknownTurns,
  markTurnsStale,
  purgeDiarizationForRun,
  startDiarizationRun,
  summarizeDiarizationRun,
  supersedeCurrentDiarizationRun
} from '../../../src/db/repositories/diarizationRepository'
import { diarizationRuns, serviceRuns, speakerClusters, speakerTurns } from '../../../src/db/schema'
import { assertAnonymousClusterLabel } from '../../../src/shared/speakerDiarization'

async function openRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
  return startRun({ title: 'Diarization repo', startSource: 'EXPLICIT' })
}

describe('diarizationRepository (VRS-276)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('opens a RUNNING CURRENT diarization run pinned to service + recording', async () => {
    const run = await openRun()
    const diarization = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: { transcript: 'abc123', recordingId: 'rec-1' }
    })

    expect(diarization.version).toBe(1)
    expect(diarization.status).toBe('RUNNING')
    expect(diarization.versionStatus).toBe('CURRENT')
    expect(diarization.profileId).toBe('manual_baseline')
    expect(diarization.featureId).toBe('speaker-perception')
    expect(diarization.taskId).toBe('speaker.diarize')
    expect(diarization.configVersion).toBe('diarization-manual-baseline-v1')
    expect(diarization.sourceHashes.transcript).toBe('abc123')
  })

  it('persists anonymous clusters + turns; rejects identity labels; explicit unknown turns are recoverable', async () => {
    const run = await openRun()
    const diarization = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })

    const completed = await completeDiarizationRun(diarization.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 2 }],
      turns: [
        {
          speakerClusterIndex: null,
          source: 'auto',
          transcriptSegmentIds: ['seg-1'],
          startServiceUs: 0,
          endServiceUs: 1_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        },
        {
          speakerClusterIndex: 0,
          source: 'auto',
          transcriptSegmentIds: ['seg-2'],
          startServiceUs: 1_500_000,
          endServiceUs: 3_000_000,
          overlap: true,
          gapAfterUs: null,
          confidence: null,
          notes: null
        }
      ]
    })

    expect(completed.status).toBe('COMPLETE')
    const turns = await listTurnsForRun(diarization.id)
    expect(turns).toHaveLength(2)
    expect(turns[0]!.speakerClusterId).toBeNull()
    expect(turns[1]!.speakerClusterId).not.toBeNull()

    const unknowns = await listUnknownTurns(diarization.id)
    expect(unknowns).toHaveLength(1)
    expect(unknowns[0]!.transcriptSegmentIds).toEqual(['seg-1'])

    // Repository defensively rejects any identity-shaped label.
    expect(() => assertAnonymousClusterLabel('pastor_bob')).toThrow()

    const summary = await summarizeDiarizationRun(diarization.id)
    expect(summary?.turnCount).toBe(2)
    expect(summary?.clusterCount).toBe(1)
    expect(summary?.reviewerTurnCount).toBe(0)
    expect(summary?.staleTurnCount).toBe(0)
  })

  it('reruns increment version and mark prior versions SUPERSEDED without deleting rows', async () => {
    const run = await openRun()
    const v1 = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v1.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: []
    })

    const v2 = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: { transcript: 'rev-2' }
    })
    await completeDiarizationRun(v2.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: []
    })

    const runs = await listDiarizationRunsForService(run.id)
    expect(runs).toHaveLength(2)
    expect(runs.map((r) => r.version)).toEqual([1, 2])
    expect(runs.find((r) => r.version === 1)?.versionStatus).toBe('SUPERSEDED')
    expect(runs.find((r) => r.version === 2)?.versionStatus).toBe('CURRENT')

    const latest = await getLatestDiarizationRun(run.id)
    expect(latest?.version).toBe(2)
  })

  it('preserves reviewer turns whose transcript coverage is unchanged; marks stale otherwise', async () => {
    const run = await openRun()
    const v1 = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v1.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: []
    })

    // Simulate a reviewer turn recorded against v1 (VRS-278 will do this later).
    const db = getDb()
    const v1Cluster = db
      .select()
      .from(speakerClusters)
      .where(eq(speakerClusters.diarizationRunId, v1.id))
      .get()
    expect(v1Cluster).toBeDefined()
    const reviewerTurnId = 'reviewer-turn-1'
    db.insert(speakerTurns)
      .values({
        id: reviewerTurnId,
        diarizationRunId: v1.id,
        serviceRunId: run.id,
        recordingId: 'rec-1',
        speakerClusterId: v1Cluster!.id,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(['seg-A']),
        startServiceUs: 0,
        endServiceUs: 1_000_000,
        overlap: false,
        gapAfterUs: null,
        confidence: null,
        notes: 'reviewer',
        createdAt: new Date()
      })
      .run()

    const reviewer = await listReviewerTurnsForCurrentRun(run.id)
    expect(reviewer).toHaveLength(1)
    expect(reviewer[0]!.speakerClusterId).toBe(v1Cluster!.id)

    // v2 preserves the reviewer turn verbatim (including cluster assignment).
    const v2 = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v2.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: [],
      preserveReviewerTurns: reviewer
    })
    const v2Turns = await listTurnsForRun(v2.id, { source: 'reviewer' })
    expect(v2Turns).toHaveLength(1)
    expect(v2Turns[0]!.stale).toBe(false)
    expect(v2Turns[0]!.speakerClusterId).toBe(v1Cluster!.id)

    // v3 marks the reviewer turn stale because underlying transcript changed.
    // The host gathers reviewer turns FIRST (from the CURRENT v2), then opens v3.
    const reviewerFromV2 = await listReviewerTurnsForCurrentRun(run.id)
    expect(reviewerFromV2).toHaveLength(1)
    const v3 = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v3.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: [],
      staleReviewerTurns: reviewerFromV2
    })
    const staleTurns = await listTurnsForRun(v3.id, { source: 'reviewer' })
    expect(staleTurns).toHaveLength(1)
    expect(staleTurns[0]!.stale).toBe(true)

    // Prior versions still resolvable (never deleted).
    const runs = await listDiarizationRunsForService(run.id)
    expect(runs.map((r) => r.version)).toEqual([1, 2, 3])
    const v1Turns = await listTurnsForRun(v1.id, { source: 'reviewer' })
    expect(v1Turns).toHaveLength(1)
  })

  it('markTurnsStale flags specific turn ids only', async () => {
    const run = await openRun()
    const v = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: [
        {
          speakerClusterIndex: null,
          source: 'auto',
          transcriptSegmentIds: ['seg-1'],
          startServiceUs: 0,
          endServiceUs: 1_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        },
        {
          speakerClusterIndex: null,
          source: 'auto',
          transcriptSegmentIds: ['seg-2'],
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        }
      ]
    })

    const [first, second] = await listTurnsForRun(v.id)
    expect(first).toBeDefined()
    expect(second).toBeDefined()

    const changes = await markTurnsStale(v.id, [first!.id])
    expect(changes).toBe(1)

    const after = await listTurnsForRun(v.id)
    expect(after.find((t) => t.id === first!.id)?.stale).toBe(true)
    expect(after.find((t) => t.id === second!.id)?.stale).toBe(false)
  })

  it('supersedeCurrentDiarizationRun closes the CURRENT version without touching prior versions', async () => {
    const run = await openRun()
    const v = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v.id, { status: 'COMPLETE' })

    const closed = await supersedeCurrentDiarizationRun(run.id, 'recording deleted')
    expect(closed).toBe(1)

    const runs = await listDiarizationRunsForService(run.id)
    expect(runs).toHaveLength(1)
    expect(runs[0]!.versionStatus).toBe('SUPERSEDED')
    expect(runs[0]!.status).toBe('SUPERSEDED')
    expect(runs[0]!.failureReason).toBe('recording deleted')
  })

  it('closeOpenDiarizationRunsForInterruptedRuns finalises RUNNING rows post-interrupt', async () => {
    const run = await openRun()
    const openDiarization = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    // Simulate an interrupted service run at the DB layer.
    const db = getDb()
    db.update(serviceRuns).set({ status: 'INTERRUPTED' }).where(eq(serviceRuns.id, run.id)).run()

    const closed = await closeOpenDiarizationRunsForInterruptedRuns()
    expect(closed).toBe(1)

    const row = db
      .select()
      .from(diarizationRuns)
      .where(eq(diarizationRuns.id, openDiarization.id))
      .get()
    expect(row?.status).toBe('FAILED')
    expect(row?.versionStatus).toBe('SUPERSEDED')
    expect(row?.failureReason).toBe('interrupted')
  })

  it('closeOpenDiarizationRunsForInterruptedRuns finalises RUNNING rows after ENDED service run', async () => {
    // Post-service diarization runs after endRun — crash must not leave CURRENT RUNNING forever.
    const run = await openRun()
    await endRun(run.id)
    const openDiarization = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })

    const closed = await closeOpenDiarizationRunsForInterruptedRuns()
    expect(closed).toBe(1)

    const db = getDb()
    const row = db
      .select()
      .from(diarizationRuns)
      .where(eq(diarizationRuns.id, openDiarization.id))
      .get()
    expect(row?.status).toBe('FAILED')
    expect(row?.versionStatus).toBe('SUPERSEDED')
  })

  it('cascade deletes diarization rows when the parent service run is discarded', async () => {
    const run = await openRun()
    const v = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: [
        {
          speakerClusterIndex: 0,
          source: 'auto',
          transcriptSegmentIds: ['seg-1'],
          startServiceUs: 0,
          endServiceUs: 1_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        }
      ]
    })

    await discardRun(run.id)

    const db = getDb()
    const remaining = db
      .select()
      .from(diarizationRuns)
      .where(eq(diarizationRuns.serviceRunId, run.id))
      .all()
    expect(remaining).toHaveLength(0)
    const turnsLeft = db
      .select()
      .from(speakerTurns)
      .where(eq(speakerTurns.serviceRunId, run.id))
      .all()
    expect(turnsLeft).toHaveLength(0)
    const clustersLeft = db
      .select()
      .from(speakerClusters)
      .where(and(eq(speakerClusters.diarizationRunId, v.id)))
      .all()
    expect(clustersLeft).toHaveLength(0)
  })

  it('purgeDiarizationForRun removes runs + turns + clusters for the service run', async () => {
    const run = await openRun()
    const v = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-1',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(v.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 0 }],
      turns: [
        {
          speakerClusterIndex: 0,
          source: 'auto',
          transcriptSegmentIds: ['seg-1'],
          startServiceUs: 0,
          endServiceUs: 1_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        }
      ]
    })

    const result = await purgeDiarizationForRun(run.id)
    expect(result.runsDeleted).toBe(1)
    expect(result.turnsDeleted).toBe(1)
    expect(result.clustersDeleted).toBe(1)

    expect(await listDiarizationRunsForService(run.id)).toHaveLength(0)
  })
})
