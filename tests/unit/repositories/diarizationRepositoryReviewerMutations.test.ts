/**
 * VRS-278 — reviewer mutations on the diarization repository.
 *
 * splitTurn / mergeTurns / relabelCluster / correctBoundary / assignTurnToCluster
 * must (a) never mutate transcript rows, (b) preserve the original turn by
 * marking it stale rather than deleting it, (c) refuse invalid inputs, and
 * (d) return typed rows the review UI can render.
 */

import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  assignTurnToCluster,
  completeDiarizationRun,
  correctBoundary,
  listTurnsForRun,
  mergeTurns,
  mergeClusters,
  splitClusterFromTurn,
  relabelCluster,
  splitTurn,
  startDiarizationRun
} from '../../../src/db/repositories/diarizationRepository'
import { speakerClusters, transcriptSegments } from '../../../src/db/schema'
import { eq } from 'drizzle-orm'

async function openRunWithDiarization(): Promise<{
  runId: string
  diarizationRunId: string
  clusterIds: string[]
}> {
  const run = await startRun({ title: 'reviewer mutations', startSource: 'EXPLICIT' })
  const diar = await startDiarizationRun({
    serviceRunId: run.id,
    recordingId: 'rec-1',
    profileId: 'manual_baseline',
    analysisRunId: null,
    sourceHashes: {}
  })
  await completeDiarizationRun(diar.id, {
    status: 'COMPLETE',
    clusters: [
      { label: 'unknown', anonymous: true, sourceTurnCount: 2 },
      { label: 'speaker_a', anonymous: true, sourceTurnCount: 0 }
    ],
    turns: [
      {
        speakerClusterIndex: 0,
        source: 'auto',
        transcriptSegmentIds: ['seg-1'],
        startServiceUs: 0,
        endServiceUs: 2_000_000,
        overlap: false,
        gapAfterUs: null,
        confidence: null,
        notes: null
      },
      {
        speakerClusterIndex: 0,
        source: 'auto',
        transcriptSegmentIds: ['seg-2'],
        startServiceUs: 2_000_000,
        endServiceUs: 4_000_000,
        overlap: false,
        gapAfterUs: null,
        confidence: null,
        notes: null
      }
    ]
  })

  const clusters = getDb()
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.diarizationRunId, diar.id))
    .all()
  return {
    runId: run.id,
    diarizationRunId: diar.id,
    clusterIds: clusters.map((c) => c.id)
  }
}

describe('diarizationRepository reviewer mutations (VRS-278)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('retains reviewed attribution for cluster merges and splits without changing automatic regeneration', async () => {
    const ctx = await openRunWithDiarization()
    const [first, second] = await listTurnsForRun(ctx.diarizationRunId)
    const { newCluster } = await splitClusterFromTurn({ turnId: second!.id })
    const after = await listTurnsForRun(ctx.diarizationRunId)
    expect(after[0]?.notes).toBeNull()
    expect(after[1]?.notes).toBe('Speaker reassigned during review')
    await mergeClusters({
      sourceClusterId: first!.speakerClusterId!,
      targetClusterId: newCluster.id
    })
    expect(
      (await listTurnsForRun(ctx.diarizationRunId)).map((t) => [
        t.speakerClusterId,
        t.notes,
        t.source
      ])
    ).toEqual(Array(2).fill([newCluster.id, 'Speaker reassigned during review', 'auto']))
  })

  it('splitTurn produces two reviewer turns and stales the original; transcript untouched', async () => {
    const ctx = await openRunWithDiarization()
    const turns = await listTurnsForRun(ctx.diarizationRunId)
    const target = turns[0]!

    const before = getDb().select().from(transcriptSegments).all().length

    const result = await splitTurn({
      turnId: target.id,
      boundaryServiceUs: 1_000_000,
      firstHalfTranscriptSegmentIds: ['seg-1']
    })

    expect(result.reviewerTurns).toHaveLength(2)
    expect(result.reviewerTurns[0]!.source).toBe('reviewer')
    expect(result.reviewerTurns[0]!.startServiceUs).toBe(0)
    expect(result.reviewerTurns[0]!.endServiceUs).toBe(1_000_000)
    expect(result.reviewerTurns[1]!.startServiceUs).toBe(1_000_000)
    expect(result.reviewerTurns[1]!.endServiceUs).toBe(2_000_000)

    const after = await listTurnsForRun(ctx.diarizationRunId)
    const original = after.find((t) => t.id === target.id)
    expect(original?.stale).toBe(true)

    // Transcript rows are untouched by reviewer edits.
    expect(getDb().select().from(transcriptSegments).all().length).toBe(before)
  })

  it('splitTurn refuses a boundary outside the original range', async () => {
    const ctx = await openRunWithDiarization()
    const [target] = await listTurnsForRun(ctx.diarizationRunId)

    await expect(splitTurn({ turnId: target!.id, boundaryServiceUs: -1 })).rejects.toThrow(/inside/)
    await expect(splitTurn({ turnId: target!.id, boundaryServiceUs: 10_000_000 })).rejects.toThrow(
      /inside/
    )
  })

  it('mergeTurns collapses two adjacent turns into one reviewer turn', async () => {
    const ctx = await openRunWithDiarization()
    const turns = await listTurnsForRun(ctx.diarizationRunId)

    const merged = await mergeTurns({ turnIds: [turns[0]!.id, turns[1]!.id] })
    expect(merged.source).toBe('reviewer')
    expect(merged.startServiceUs).toBe(0)
    expect(merged.endServiceUs).toBe(4_000_000)
    expect(merged.transcriptSegmentIds).toEqual(['seg-1', 'seg-2'])

    const after = await listTurnsForRun(ctx.diarizationRunId)
    const originals = after.filter((t) => turns.some((o) => o.id === t.id))
    expect(originals.every((t) => t.stale)).toBe(true)
  })

  it('mergeTurns rejects non-adjacent turns', async () => {
    const run = await startRun({ title: 'non-adjacent merge', startSource: 'EXPLICIT' })
    const diar = await startDiarizationRun({
      serviceRunId: run.id,
      recordingId: 'rec-gap',
      profileId: 'manual_baseline',
      analysisRunId: null,
      sourceHashes: {}
    })
    await completeDiarizationRun(diar.id, {
      status: 'COMPLETE',
      clusters: [{ label: 'unknown', anonymous: true, sourceTurnCount: 3 }],
      turns: [
        {
          speakerClusterIndex: 0,
          source: 'auto',
          transcriptSegmentIds: ['a'],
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
          transcriptSegmentIds: ['b'],
          startServiceUs: 1_000_000,
          endServiceUs: 2_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        },
        {
          speakerClusterIndex: 0,
          source: 'auto',
          transcriptSegmentIds: ['c'],
          startServiceUs: 2_000_000,
          endServiceUs: 3_000_000,
          overlap: false,
          gapAfterUs: null,
          confidence: null,
          notes: null
        }
      ]
    })
    const turns = await listTurnsForRun(diar.id)
    // Skip the middle turn — not adjacent.
    await expect(mergeTurns({ turnIds: [turns[0]!.id, turns[2]!.id] })).rejects.toThrow(
      /adjacent|intervening/
    )
  })

  it('mergeTurns rejects a single-turn request', async () => {
    const ctx = await openRunWithDiarization()
    const [target] = await listTurnsForRun(ctx.diarizationRunId)
    await expect(mergeTurns({ turnIds: [target!.id] })).rejects.toThrow(/at least two/)
  })

  it('relabelCluster keeps the label anonymous but updates it', async () => {
    const ctx = await openRunWithDiarization()
    const [firstClusterId] = ctx.clusterIds
    const updated = await relabelCluster({
      clusterId: firstClusterId!,
      label: 'speaker_c'
    })
    expect(updated.label).toBe('speaker_c')
  })

  it('relabelCluster refuses identity-shaped labels', async () => {
    const ctx = await openRunWithDiarization()
    const [firstClusterId] = ctx.clusterIds
    await expect(
      relabelCluster({ clusterId: firstClusterId!, label: 'pastor_bob' })
    ).rejects.toThrow()
  })

  it('correctBoundary on an auto turn inserts a reviewer turn and stales the original', async () => {
    const ctx = await openRunWithDiarization()
    const [target] = await listTurnsForRun(ctx.diarizationRunId)
    const result = await correctBoundary({
      turnId: target!.id,
      startServiceUs: 500_000,
      endServiceUs: 1_500_000
    })
    // correctBoundary returns the effective turn (new reviewer row) for auto sources.
    expect(result.startServiceUs).toBe(500_000)
    expect(result.endServiceUs).toBe(1_500_000)
    expect(result.source).toBe('reviewer')

    const after = await listTurnsForRun(ctx.diarizationRunId)
    const originalRow = after.find((t) => t.id === target!.id)
    expect(originalRow?.stale).toBe(true)
  })

  it('assignTurnToCluster reassigns via a reviewer-source turn', async () => {
    const ctx = await openRunWithDiarization()
    const [target] = await listTurnsForRun(ctx.diarizationRunId)
    const secondClusterId = ctx.clusterIds[1]!
    const reviewerTurn = await assignTurnToCluster({
      turnId: target!.id,
      speakerClusterId: secondClusterId
    })
    expect(reviewerTurn.source).toBe('reviewer')
    expect(reviewerTurn.speakerClusterId).toBe(secondClusterId)

    const after = await listTurnsForRun(ctx.diarizationRunId)
    expect(after.find((t) => t.id === target!.id)?.stale).toBe(true)
  })
})
