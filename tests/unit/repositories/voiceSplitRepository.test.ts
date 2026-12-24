import { eq } from 'drizzle-orm'
import {
  closeActiveTestDatabase,
  createTestDatabase,
  getActiveTestSqlite
} from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { startRun, endRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  getVoiceSplitSnapshot,
  applyVoiceSplitSnapshot,
  startDiarizationRun,
  completeDiarizationRun,
  type VoiceSplitSnapshot
} from '../../../src/db/repositories/diarizationRepository'
import {
  archivedServices,
  speakerTurns,
  speakerClusters,
  serviceRuns,
  diarizationRuns,
  serviceParticipants,
  speakerAssignments,
  speakerSuggestions,
  persons
} from '../../../src/db/schema'

async function setup(): Promise<VoiceSplitSnapshot> {
  const { id: serviceRunId } = await startRun({ title: 'Split', startSource: 'EXPLICIT' })
  await endRun(serviceRunId)
  const { id: diarizationRunId } = await startDiarizationRun({
    serviceRunId,
    recordingId: 'recording',
    profileId: 'real_model_shipped',
    analysisRunId: null,
    sourceHashes: {}
  })
  await completeDiarizationRun(diarizationRunId, {
    status: 'COMPLETE',
    clusters: [
      { label: 'speaker_1', anonymous: true, sourceTurnCount: 6 },
      { label: 'speaker_9', anonymous: true, sourceTurnCount: 1 }
    ],
    turns: Array.from({ length: 7 }, (_, i) => ({
      speakerClusterIndex: i === 6 ? 1 : 0,
      source: 'auto',
      transcriptSegmentIds: [],
      startServiceUs: i * 2_000_000,
      endServiceUs: i * 2_000_000 + 1_500_000,
      overlap: false,
      gapAfterUs: null,
      confidence: null,
      notes: null
    }))
  })
  const { id: clusterId } = getDb()
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.label, 'speaker_1'))
    .get()!
  return getVoiceSplitSnapshot({ serviceRunId, diarizationRunId, clusterId })
}

function link(
  { serviceRunId, diarizationRunId, clusterId }: VoiceSplitSnapshot,
  turnId?: string
): void {
  const now = new Date()
  const db = getDb()
  db.insert(serviceParticipants)
    .values({
      id: 'participant',
      serviceRunId,
      kind: 'ANONYMOUS',
      displayLabel: 'Reader',
      createdAt: now,
      updatedAt: now
    })
    .run()
  db.insert(speakerAssignments)
    .values({
      id: 'link',
      serviceRunId,
      diarizationRunId,
      serviceParticipantId: 'participant',
      scope: turnId ? 'TURN' : 'CLUSTER',
      speakerTurnId: turnId ?? null,
      speakerClusterId: turnId ? null : clusterId,
      source: 'reviewer',
      createdAt: now
    })
    .run()
}

describe('voice split transaction', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
  })
  afterEach(closeActiveTestDatabase)

  it('moves only confirmed turns, preserving protected evidence and anonymous labels', async () => {
    const initial = await setup()
    const db = getDb()
    link(initial, initial.turns[0]!.id)
    const snapshot = getVoiceSplitSnapshot(initial)
    expect(snapshot.excludedCount).toBe(1)
    const move = snapshot.turns.slice(0, 2).map((t) => t.id)
    const before = db.select().from(speakerTurns).all()
    applyVoiceSplitSnapshot(snapshot, move)
    const clusters = db.select().from(speakerClusters).all()
    const created = clusters.find((c) => c.label === 'speaker_10')!
    expect(created.sourceTurnCount).toBe(2)
    expect(clusters.find((c) => c.id === snapshot.clusterId)?.sourceTurnCount).toBe(4)
    expect(clusters.find((c) => c.label === 'speaker_9')?.sourceTurnCount).toBe(1)
    expect(db.select().from(speakerTurns).all()).toEqual(
      before.map((t) =>
        move.includes(t.id)
          ? { ...t, speakerClusterId: created.id, notes: 'Speaker reassigned during review' }
          : t
      )
    )
    expect(() => applyVoiceSplitSnapshot(snapshot, move)).toThrow(/changed/)
  })

  it('excludes stale, reviewed, overlapping, short, reassigned and mismatched turns', async () => {
    const snapshot = await setup()
    const patches = [
      { stale: true },
      { source: 'reviewer' },
      { overlap: true },
      { endServiceUs: 7_499_999 },
      { notes: 'Speaker reassigned during review' },
      { recordingId: 'other' }
    ]
    patches.forEach((patch, i) =>
      getDb()
        .update(speakerTurns)
        .set(patch)
        .where(eq(speakerTurns.id, snapshot.turns[i]!.id))
        .run()
    )
    expect(getVoiceSplitSnapshot(snapshot)).toMatchObject({ turns: [], excludedCount: 6 })
  })

  it('excludes intersections with other speakers including nested reviewer corrections, allowing adjacent audio', async () => {
    const snapshot = await setup()
    getDb()
      .update(speakerTurns)
      .set({ source: 'reviewer', startServiceUs: 1_000_000, endServiceUs: 6_000_000 })
      .where(eq(speakerTurns.startServiceUs, 12_000_000))
      .run()
    expect(getVoiceSplitSnapshot(snapshot).turns).toEqual(snapshot.turns.slice(3))
  })

  it('rejects foreign, repeated and undersized partitions and rolls back failed writes', async () => {
    const snapshot = await setup()
    const ids = snapshot.turns.map((t) => t.id)
    for (const move of [[ids[0]!], [ids[0]!, ids[0]!], [ids[0]!, 'foreign'], ids.slice(1)])
      expect(() => applyVoiceSplitSnapshot(snapshot, move)).toThrow(/eligible/)
    getActiveTestSqlite()!.exec(
      "CREATE TRIGGER fail_count BEFORE UPDATE ON speaker_clusters BEGIN SELECT RAISE(ABORT,'count failed'); END"
    )
    expect(() => applyVoiceSplitSnapshot(snapshot, ids.slice(0, 2))).toThrow(/count failed/)
    expect(getVoiceSplitSnapshot(snapshot)).toEqual(snapshot)
  })

  it('refuses a new cluster link or suggestion before confirmation', async () => {
    const snapshot = await setup()
    const { serviceRunId, diarizationRunId, clusterId } = snapshot
    const db = getDb()
    const now = new Date()
    const apply = (): void =>
      applyVoiceSplitSnapshot(
        snapshot,
        snapshot.turns.slice(0, 2).map((t) => t.id)
      )
    db.insert(persons)
      .values({ id: 'person', displayName: 'Reader', createdAt: now, updatedAt: now })
      .run()
    db.insert(speakerSuggestions)
      .values({
        id: 'suggestion',
        serviceRunId,
        diarizationRunId,
        speakerClusterId: clusterId,
        suggestedPersonId: 'person',
        origin: 'manual_hint',
        createdAt: now
      })
      .run()
    expect(apply).toThrow(/protected/)
    db.delete(speakerSuggestions).run()
    link(snapshot)
    expect(apply).toThrow(/protected/)
  })

  it('refuses a service hidden or deleted after preview', async () => {
    const snapshot = await setup()
    const db = getDb()
    db.insert(archivedServices)
      .values({
        serviceRunId: snapshot.serviceRunId,
        contractVersion: 1,
        lifecycleState: 'FINALIZED',
        retentionJson: '{}',
        visibilityJson: '{"mayListLocally":false}',
        deletionGeneration: 0,
        evidenceRefsJson: '[]',
        provenanceJson: '{}',
        reviewedParticipantRefsJson: '[]',
        archivedAt: new Date(),
        payloadJson: '{}',
        updatedAt: new Date()
      })
      .run()
    const apply = (): void =>
      applyVoiceSplitSnapshot(
        snapshot,
        snapshot.turns.slice(0, 2).map((t) => t.id)
      )
    expect(apply).toThrow(/available/)
    db.update(archivedServices)
      .set({ visibilityJson: '{"mayListLocally":true}', lifecycleState: 'TOMBSTONED' })
      .run()
    expect(apply).toThrow(/available/)
  })

  it('refuses stale, incomplete, baseline, unavailable, unknown or worship evidence', async () => {
    const snapshot = await setup()
    const db = getDb()
    const apply = (): void =>
      applyVoiceSplitSnapshot(
        snapshot,
        snapshot.turns.slice(0, 2).map((t) => t.id)
      )
    for (const label of ['unknown', 'cluster_worship_song']) {
      db.update(speakerClusters)
        .set({ label })
        .where(eq(speakerClusters.id, snapshot.clusterId))
        .run()
      expect(apply).toThrow(/individual/)
    }
    const original = db.select().from(diarizationRuns).get()!
    for (const change of [
      { status: 'FAILED' },
      { versionStatus: 'SUPERSEDED' },
      { profileId: 'manual_baseline' }
    ]) {
      db.update(diarizationRuns)
        .set({ ...original, ...change })
        .run()
      expect(apply).toThrow(/current/)
    }
    db.update(serviceRuns).set({ status: 'ACTIVE' }).run()
    expect(apply).toThrow(/ended/)
  })
})
