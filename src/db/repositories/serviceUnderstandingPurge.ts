/**
 * Operator purge of post-service understanding artifacts for a run (VRS-226).
 * Deletes version roots; child rows cascade via FK. Does not delete service_runs/events.
 * Also clears archive searchable derivatives (VRS-269 search_indexes cascade).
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
import { cascadeArchiveSearchIndexesForRun } from './serviceArchiveRepository'
import { listDiarizationRunsForService, purgeDiarizationForRun } from './diarizationRepository'
import { purgeSpeakerIdentityForRun } from './speakerIdentityRepository'
import { purgeRunClusterCentroids } from '../../main/speakerDiarization/clusterCentroidStore'

export async function purgeServiceUnderstandingForRun(serviceRunId: string): Promise<{
  derivedVersionsDeleted: number
  archiveSearchCleared: boolean
  diarizationRunsDeleted: number
  diarizationTurnsDeleted: number
  diarizationClustersDeleted: number
  identityParticipantsDeleted: number
  identityAssignmentsDeleted: number
  identitySuggestionsDeleted: number
  identityGenerationsRecorded: number
}> {
  const db = getDb()
  const derived = db.transaction((tx) => {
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

  const priorDiarizationRuns = await listDiarizationRunsForService(serviceRunId).catch(() => [])
  cascadeArchiveSearchIndexesForRun(serviceRunId)
  // VRS-276: purge diarization runs + turns + clusters cascade off the same service run.
  const diarization = await purgeDiarizationForRun(serviceRunId)
  for (const run of priorDiarizationRuns) {
    purgeRunClusterCentroids(run.id)
  }
  // VRS-277: reviewed identity — remove participants/assignments/suggestions
  // for the run and record `PARTICIPANT`-scoped deletion generations so
  // downstream biometric derivative stores (VRS-280+) invalidate on next
  // read. `persons` + `voice_enrollment_consents` are intentionally preserved
  // — they belong to the local person directory and outlive individual runs.
  const identity = await purgeSpeakerIdentityForRun(serviceRunId)
  return {
    ...derived,
    archiveSearchCleared: true,
    diarizationRunsDeleted: diarization.runsDeleted,
    diarizationTurnsDeleted: diarization.turnsDeleted,
    diarizationClustersDeleted: diarization.clustersDeleted,
    identityParticipantsDeleted: identity.participantsDeleted,
    identityAssignmentsDeleted: identity.assignmentsDeleted,
    identitySuggestionsDeleted: identity.suggestionsDeleted,
    identityGenerationsRecorded: identity.generationsRecorded
  }
}
