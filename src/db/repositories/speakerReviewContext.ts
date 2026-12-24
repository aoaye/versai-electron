import { and, eq } from 'drizzle-orm'
import type { getDb } from '../db'
import { archivedServices, diarizationRuns, serviceRuns } from '../schema'

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]

/** Recheck availability and evidence inside the same transaction as the review. */
export function requireSpeakerReviewContext(
  tx: Tx,
  serviceRunId: string,
  diarizationRunId: string
): {
  service: typeof serviceRuns.$inferSelect
  archive:
    | { state: string; tombstone: string | null; visibility: string; generation: number }
    | undefined
  run: typeof diarizationRuns.$inferSelect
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
    throw new Error('Select an available, ended service to review speakers.')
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
    !run.recordingId.trim()
  ) {
    throw new Error('Refresh the service and select the current completed speaker analysis.')
  }
  return { service, archive, run }
}
