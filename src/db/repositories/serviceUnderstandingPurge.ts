/**
 * Operator purge of post-service understanding artifacts for a run (VRS-226).
 * Deletes version roots; child rows cascade via FK. Does not delete service_runs/events.
 */

import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import {
  planActualAlignmentVersions,
  serviceFactVersions,
  serviceNoteVersions,
  servicePlanSnapshots,
  serviceTimelineVersions,
  topicDetectionVersions
} from '../schema'

export async function purgeServiceUnderstandingForRun(serviceRunId: string): Promise<{
  derivedVersionsDeleted: number
}> {
  const db = getDb()
  return db.transaction((tx) => {
    let derivedVersionsDeleted = 0

    // Notes / facts / topics first (no cross-deps among version roots).
    derivedVersionsDeleted += tx
      .delete(serviceNoteVersions)
      .where(eq(serviceNoteVersions.serviceRunId, serviceRunId))
      .run().changes
    derivedVersionsDeleted += tx
      .delete(serviceFactVersions)
      .where(eq(serviceFactVersions.serviceRunId, serviceRunId))
      .run().changes
    derivedVersionsDeleted += tx
      .delete(topicDetectionVersions)
      .where(eq(topicDetectionVersions.serviceRunId, serviceRunId))
      .run().changes

    // Plan alignment references snapshots + timeline — drop alignments before either.
    derivedVersionsDeleted += tx
      .delete(planActualAlignmentVersions)
      .where(eq(planActualAlignmentVersions.serviceRunId, serviceRunId))
      .run().changes
    derivedVersionsDeleted += tx
      .delete(servicePlanSnapshots)
      .where(eq(servicePlanSnapshots.serviceRunId, serviceRunId))
      .run().changes
    derivedVersionsDeleted += tx
      .delete(serviceTimelineVersions)
      .where(eq(serviceTimelineVersions.serviceRunId, serviceRunId))
      .run().changes

    return { derivedVersionsDeleted }
  })
}
