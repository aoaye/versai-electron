import { createHash, randomUUID } from 'node:crypto'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { assertAnonymousClusterLabel } from '../../shared/speakerDiarization'
import { getDb } from '../db'
import {
  archivedServices,
  diarizationRuns,
  serviceRuns,
  speakerAssignments,
  speakerClusters,
  speakerSuggestions,
  speakerTurns
} from '../schema'

interface VoiceSplitTarget {
  serviceRunId: string
  diarizationRunId: string
  clusterId: string
}

export interface VoiceSplitSnapshot extends VoiceSplitTarget {
  recordingId: string
  turns: { id: string; startServiceUs: number; endServiceUs: number }[]
  excludedCount: number
  fingerprint: string
}

export function nextSpeakerLabel(clusters: readonly { label: string }[]): string {
  let maxIndex = 0
  for (const { label } of clusters) {
    const match = /^speaker_(\d+)$/.exec(label)
    if (match) maxIndex = Math.max(maxIndex, Number(match[1]))
  }
  if (!Number.isSafeInteger(maxIndex + 1)) throw new Error('Invalid speaker number')
  const label = `speaker_${maxIndex + 1}`
  assertAnonymousClusterLabel(label)
  return label
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]

function readState(
  tx: Tx,
  { serviceRunId, diarizationRunId, clusterId }: VoiceSplitTarget
): {
  snapshot: VoiceSplitSnapshot
  clusters: (typeof speakerClusters.$inferSelect)[]
  activeCount: number
} {
  const service = tx.select().from(serviceRuns).where(eq(serviceRuns.id, serviceRunId)).get()
  const archive = tx
    .select({
      state: archivedServices.lifecycleState,
      tombstone: archivedServices.tombstoneJson,
      visibility: archivedServices.visibilityJson,
      generation: archivedServices.deletionGeneration
    })
    .from(archivedServices)
    .where(eq(archivedServices.serviceRunId, serviceRunId))
    .get()
  if (
    service?.status !== 'ENDED' ||
    !service.endedAt ||
    (archive &&
      (archive.tombstone !== null ||
        (JSON.parse(archive.visibility) as { mayListLocally?: unknown } | null)?.mayListLocally !==
          true ||
        !['DRAFT', 'FINALIZED', 'REOPENED'].includes(archive.state)))
  ) {
    throw new Error('Select an available, ended service to split a voice.')
  }
  const current = tx
    .select()
    .from(diarizationRuns)
    .where(
      and(
        eq(diarizationRuns.serviceRunId, serviceRunId),
        eq(diarizationRuns.versionStatus, 'CURRENT')
      )
    )
    .all()
  const run = current[0]
  if (
    current.length !== 1 ||
    !run ||
    run.id !== diarizationRunId ||
    run.status !== 'COMPLETE' ||
    !run.endedAt ||
    run.profileId !== 'real_model_shipped' ||
    !run.recordingId.trim()
  ) {
    throw new Error('Refresh the service and select the current completed speaker analysis.')
  }
  const clusters = tx
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.diarizationRunId, diarizationRunId))
    .orderBy(asc(speakerClusters.id))
    .all()
  const cluster = clusters.find((c) => c.id === clusterId)
  // The shipped model only numbers solo speakers. Unknown and worship groups are never eligible.
  if (!cluster?.anonymous || !/^speaker_\d+$/.test(cluster.label))
    throw new Error('Select an individual model speaker.')
  const assignments = tx
    .select()
    .from(speakerAssignments)
    .where(eq(speakerAssignments.diarizationRunId, diarizationRunId))
    .orderBy(asc(speakerAssignments.id))
    .all()
  const suggestion = tx
    .select({ id: speakerSuggestions.id })
    .from(speakerSuggestions)
    .where(eq(speakerSuggestions.speakerClusterId, clusterId))
    .get()
  if (suggestion || assignments.some((a) => a.speakerClusterId === clusterId))
    throw new Error('This speaker has a protected assignment or suggestion.')
  const protectedIds = new Set(assignments.map((a) => a.speakerTurnId))
  const rows = tx
    .select()
    .from(speakerTurns)
    .where(eq(speakerTurns.diarizationRunId, diarizationRunId))
    .orderBy(asc(speakerTurns.startServiceUs), asc(speakerTurns.id))
    .all()

  // Sweep all live intervals, including reviewer overrides and other clusters.
  // A turn intersects an earlier span iff it starts before the furthest end.
  const intervals = rows.filter(
    (t): t is typeof t & { startServiceUs: number; endServiceUs: number } =>
      !t.stale &&
      t.startServiceUs !== null &&
      t.endServiceUs !== null &&
      t.endServiceUs > t.startServiceUs
  )
  const turns: VoiceSplitSnapshot['turns'] = []
  let furthestEnd = -Infinity
  for (const [index, t] of intervals.entries()) {
    const { id, startServiceUs, endServiceUs } = t
    const overlaps =
      startServiceUs < furthestEnd ||
      (intervals[index + 1]?.startServiceUs ?? Infinity) < endServiceUs
    furthestEnd = Math.max(furthestEnd, endServiceUs)
    if (
      t.speakerClusterId !== clusterId ||
      t.serviceRunId !== serviceRunId ||
      t.recordingId !== run.recordingId ||
      t.source !== 'auto' ||
      t.notes !== null ||
      protectedIds.has(id) ||
      t.overlap ||
      overlaps ||
      !Number.isSafeInteger(startServiceUs) ||
      !Number.isSafeInteger(endServiceUs) ||
      startServiceUs < 0 ||
      endServiceUs - startServiceUs < 1_500_000
    )
      continue
    turns.push({ id, startServiceUs, endServiceUs })
  }
  const selected = rows.filter((t) => t.speakerClusterId === clusterId)
  const snapshot: VoiceSplitSnapshot = {
    serviceRunId,
    diarizationRunId,
    clusterId,
    recordingId: run.recordingId,
    turns,
    excludedCount: selected.length - turns.length,
    fingerprint: createHash('sha256')
      .update(JSON.stringify([clusterId, service, archive, run, clusters, rows, assignments]))
      .digest('hex')
  }
  return { snapshot, clusters, activeCount: selected.filter((t) => !t.stale).length }
}

export function getVoiceSplitSnapshot(input: VoiceSplitTarget): VoiceSplitSnapshot {
  return getDb().transaction((tx) => readState(tx, input).snapshot)
}

export function applyVoiceSplitSnapshot(snapshot: VoiceSplitSnapshot, moveIds: string[]): void {
  getDb().transaction(
    (tx) => {
      const { snapshot: current, clusters, activeCount } = readState(tx, snapshot)
      if (
        current.fingerprint !== snapshot.fingerprint ||
        current.recordingId !== snapshot.recordingId ||
        JSON.stringify(current.turns) !== JSON.stringify(snapshot.turns)
      )
        throw new Error('Speaker evidence changed. Preview the split again.')
      const eligible = new Set(current.turns.map((t) => t.id))
      if (
        moveIds.length < 2 ||
        eligible.size - moveIds.length < 2 ||
        new Set(moveIds).size !== moveIds.length ||
        moveIds.some((id) => !eligible.has(id))
      ) {
        throw new Error('A split requires two distinct eligible turns in each group.')
      }
      const id = randomUUID()
      tx.insert(speakerClusters)
        .values({
          id,
          diarizationRunId: current.diarizationRunId,
          label: nextSpeakerLabel(clusters),
          anonymous: true,
          sourceTurnCount: moveIds.length,
          createdAt: new Date()
        })
        .run()
      for (let i = 0; i < moveIds.length; i += 500) {
        const batch = moveIds.slice(i, i + 500)
        const result = tx
          .update(speakerTurns)
          .set({ speakerClusterId: id, notes: 'Speaker reassigned during review' })
          .where(
            and(
              eq(speakerTurns.speakerClusterId, current.clusterId),
              inArray(speakerTurns.id, batch)
            )
          )
          .run()
        if (result.changes !== batch.length)
          throw new Error('Speaker evidence changed. Preview the split again.')
      }
      const countUpdate = tx
        .update(speakerClusters)
        .set({ sourceTurnCount: activeCount - moveIds.length })
        .where(eq(speakerClusters.id, current.clusterId))
        .run()
      if (countUpdate.changes !== 1)
        throw new Error('Speaker evidence changed. Preview the split again.')
    },
    { behavior: 'immediate' }
  )
}
