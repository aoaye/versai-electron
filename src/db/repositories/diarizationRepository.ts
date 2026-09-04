/**
 * Post-service speaker diarization persistence (VRS-276).
 *
 * Immutable diarization runs + anonymous cluster/turn evidence. Reruns keep
 * prior versions in place (marked SUPERSEDED) so reviewer refs from VRS-278
 * stay resolvable. Never writes speaker identity or embeddings — the shared
 * `anonymousClusterLabelSchema` guard is enforced on every insert.
 */

import { randomUUID } from 'crypto'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { diarizationRuns, serviceRuns, speakerClusters, speakerTurns } from '../schema'
import {
  SPEAKER_DIARIZE_CONFIG_VERSION,
  SPEAKER_DIARIZE_FEATURE_ID,
  SPEAKER_DIARIZE_TASK_ID,
  assertAnonymousClusterLabel,
  type DiarizationAdapterClusterInput,
  type DiarizationAdapterTurnInput,
  type DiarizationRun,
  type DiarizationRunStatus,
  type DiarizationRunSummary,
  type DiarizationTurnSource,
  type DiarizationVersionStatus,
  type SpeakerCluster,
  type SpeakerTurn
} from '../../shared/speakerDiarization'
import type { DiarizationProfileId } from '../../shared/speakerDiarization/diarizationProfile'

export interface StartDiarizationRunInput {
  serviceRunId: string
  recordingId: string
  profileId: DiarizationProfileId
  analysisRunId: string | null
  sourceHashes: Record<string, string>
  configVersion?: string
}

export interface CompleteDiarizationRunInput {
  status: Exclude<DiarizationRunStatus, 'RUNNING'>
  failureReason?: string | null
  clusters?: readonly DiarizationAdapterClusterInput[]
  turns?: readonly DiarizationAdapterTurnInput[]
  /**
   * Reviewer turns from a prior version whose transcript_segment coverage still
   * matches the current transcript state. Preserved verbatim to keep VRS-278
   * assignments across reruns.
   */
  preserveReviewerTurns?: readonly SpeakerTurn[]
  /** Reviewer turns whose transcript contentHash changed → mark stale. */
  staleReviewerTurns?: readonly SpeakerTurn[]
}

function mapRun(row: typeof diarizationRuns.$inferSelect): DiarizationRun {
  let sourceHashes: Record<string, string> = {}
  try {
    sourceHashes = JSON.parse(row.sourceHashesJson) as Record<string, string>
  } catch {
    sourceHashes = {}
  }
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    recordingId: row.recordingId,
    version: row.version,
    status: row.status as DiarizationRunStatus,
    versionStatus: row.versionStatus as DiarizationVersionStatus,
    profileId: row.profileId as DiarizationProfileId,
    featureId: SPEAKER_DIARIZE_FEATURE_ID,
    taskId: SPEAKER_DIARIZE_TASK_ID,
    configVersion: row.configVersion,
    analysisRunId: row.analysisRunId ?? null,
    sourceHashes,
    failureReason: row.failureReason ?? null,
    startedAt: row.startedAt,
    endedAt: row.endedAt ?? null,
    createdAt: row.createdAt
  }
}

function mapCluster(row: typeof speakerClusters.$inferSelect): SpeakerCluster {
  return {
    id: row.id,
    diarizationRunId: row.diarizationRunId,
    label: row.label,
    anonymous: true,
    sourceTurnCount: row.sourceTurnCount,
    createdAt: row.createdAt
  }
}

function mapTurn(row: typeof speakerTurns.$inferSelect): SpeakerTurn {
  let transcriptSegmentIds: string[] = []
  try {
    const parsed = JSON.parse(row.transcriptSegmentIdsJson) as unknown
    if (Array.isArray(parsed)) {
      transcriptSegmentIds = parsed.filter((v): v is string => typeof v === 'string')
    }
  } catch {
    transcriptSegmentIds = []
  }
  return {
    id: row.id,
    diarizationRunId: row.diarizationRunId,
    serviceRunId: row.serviceRunId,
    recordingId: row.recordingId,
    speakerClusterId: row.speakerClusterId ?? null,
    source: row.source as DiarizationTurnSource,
    stale: Boolean(row.stale),
    transcriptSegmentIds,
    startServiceUs: row.startServiceUs ?? null,
    endServiceUs: row.endServiceUs ?? null,
    overlap: Boolean(row.overlap),
    gapAfterUs: row.gapAfterUs ?? null,
    confidence: row.confidence ?? null,
    notes: row.notes ?? null,
    createdAt: row.createdAt
  }
}

function nextVersion(serviceRunId: string): number {
  const db = getDb()
  const row = db
    .select({ maxVersion: diarizationRuns.version })
    .from(diarizationRuns)
    .where(eq(diarizationRuns.serviceRunId, serviceRunId))
    .orderBy(desc(diarizationRuns.version))
    .get()
  return (row?.maxVersion ?? 0) + 1
}

/**
 * Open a new diarization run row (RUNNING, versionStatus=CURRENT). Marks any
 * prior CURRENT rows for the service as SUPERSEDED so callers never observe
 * two CURRENT rows simultaneously.
 */
export async function startDiarizationRun(
  input: StartDiarizationRunInput
): Promise<DiarizationRun> {
  const db = getDb()
  const runExists = db
    .select({ id: serviceRuns.id })
    .from(serviceRuns)
    .where(eq(serviceRuns.id, input.serviceRunId))
    .get()
  if (!runExists) throw new Error(`Service run not found: ${input.serviceRunId}`)

  const now = new Date()
  const id = randomUUID()
  const version = nextVersion(input.serviceRunId)
  const configVersion = input.configVersion ?? SPEAKER_DIARIZE_CONFIG_VERSION

  // Collect run ids that will transition to SUPERSEDED in this call so we
  // can stale any PENDING VRS-277 suggestions attached to them after commit.
  const supersededRunIds = db
    .select({ id: diarizationRuns.id })
    .from(diarizationRuns)
    .where(
      and(
        eq(diarizationRuns.serviceRunId, input.serviceRunId),
        eq(diarizationRuns.versionStatus, 'CURRENT')
      )
    )
    .all()
    .map((row) => row.id)

  db.transaction((tx) => {
    tx.update(diarizationRuns)
      .set({ versionStatus: 'SUPERSEDED' })
      .where(
        and(
          eq(diarizationRuns.serviceRunId, input.serviceRunId),
          eq(diarizationRuns.versionStatus, 'CURRENT')
        )
      )
      .run()

    tx.insert(diarizationRuns)
      .values({
        id,
        serviceRunId: input.serviceRunId,
        recordingId: input.recordingId,
        version,
        status: 'RUNNING',
        versionStatus: 'CURRENT',
        profileId: input.profileId,
        featureId: SPEAKER_DIARIZE_FEATURE_ID,
        taskId: SPEAKER_DIARIZE_TASK_ID,
        configVersion,
        analysisRunId: input.analysisRunId,
        sourceHashesJson: JSON.stringify(input.sourceHashes ?? {}),
        failureReason: null,
        startedAt: now,
        endedAt: null,
        createdAt: now
      })
      .run()
  })

  await staleSuggestionsForRuns(supersededRunIds)

  const row = db.select().from(diarizationRuns).where(eq(diarizationRuns.id, id)).get()
  if (!row) throw new Error('Failed to open diarization run')
  return mapRun(row)
}

/**
 * VRS-277 hook — mark PENDING suggestions on newly-superseded diarization
 * runs as STALE. Dynamically imported to keep the diarization repo free of
 * a top-level dependency on the identity module (mirrors the transcript
 * cleanup pattern in `serviceEventRepository.endRun`).
 */
async function staleSuggestionsForRuns(runIds: readonly string[]): Promise<void> {
  if (runIds.length === 0) return
  try {
    const { markSuggestionsStaleForDiarizationRun } = await import('./speakerIdentityRepository')
    for (const runId of runIds) {
      await markSuggestionsStaleForDiarizationRun(runId)
    }
  } catch (err) {
    console.warn('[speaker-identity] failed to stale suggestions on supersede', err)
  }
}

type DiarizationTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0]

function persistOutputWithinTx(
  tx: DiarizationTx,
  runId: string,
  serviceRunId: string,
  recordingId: string,
  now: Date,
  clusters: readonly DiarizationAdapterClusterInput[],
  turns: readonly DiarizationAdapterTurnInput[]
): void {
  const clusterIdsByIndex = new Map<number, string>()
  let clusterIndex = 0
  for (const cluster of clusters) {
    assertAnonymousClusterLabel(cluster.label)
    const id = randomUUID()
    tx.insert(speakerClusters)
      .values({
        id,
        diarizationRunId: runId,
        label: cluster.label,
        anonymous: true,
        sourceTurnCount: cluster.sourceTurnCount,
        createdAt: now
      })
      .run()
    clusterIdsByIndex.set(clusterIndex, id)
    clusterIndex += 1
  }

  for (const turn of turns) {
    if (turn.source === 'reviewer') {
      throw new Error(
        'Adapter output cannot contain reviewer turns; reviewer turns are appended out-of-band'
      )
    }
    const clusterId =
      turn.speakerClusterIndex === null
        ? null
        : (clusterIdsByIndex.get(turn.speakerClusterIndex) ?? null)
    tx.insert(speakerTurns)
      .values({
        id: randomUUID(),
        diarizationRunId: runId,
        serviceRunId,
        recordingId,
        speakerClusterId: clusterId,
        source: turn.source,
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(turn.transcriptSegmentIds),
        startServiceUs: turn.startServiceUs,
        endServiceUs: turn.endServiceUs,
        overlap: turn.overlap,
        gapAfterUs: turn.gapAfterUs,
        confidence: turn.confidence,
        notes: turn.notes,
        createdAt: now
      })
      .run()
  }
}

/**
 * Finalize the diarization run: write clusters/turns, mark status, and
 * preserve/mark-stale reviewer turns from prior versions.
 */
export async function completeDiarizationRun(
  id: string,
  input: CompleteDiarizationRunInput
): Promise<DiarizationRun> {
  const db = getDb()
  const existing = db.select().from(diarizationRuns).where(eq(diarizationRuns.id, id)).get()
  if (!existing) throw new Error('Diarization run not found')

  const now = new Date()
  db.transaction((tx) => {
    if (input.status === 'COMPLETE' && (input.clusters?.length || input.turns?.length)) {
      persistOutputWithinTx(
        tx,
        id,
        existing.serviceRunId,
        existing.recordingId,
        now,
        input.clusters ?? [],
        input.turns ?? []
      )
    }

    if (input.preserveReviewerTurns && input.preserveReviewerTurns.length > 0) {
      for (const turn of input.preserveReviewerTurns) {
        tx.insert(speakerTurns)
          .values({
            id: randomUUID(),
            diarizationRunId: id,
            serviceRunId: existing.serviceRunId,
            recordingId: existing.recordingId,
            speakerClusterId: turn.speakerClusterId,
            source: 'reviewer',
            stale: false,
            transcriptSegmentIdsJson: JSON.stringify(turn.transcriptSegmentIds),
            startServiceUs: turn.startServiceUs,
            endServiceUs: turn.endServiceUs,
            overlap: turn.overlap,
            gapAfterUs: turn.gapAfterUs,
            confidence: turn.confidence,
            notes: turn.notes,
            createdAt: now
          })
          .run()
      }
    }

    if (input.staleReviewerTurns && input.staleReviewerTurns.length > 0) {
      for (const turn of input.staleReviewerTurns) {
        tx.insert(speakerTurns)
          .values({
            id: randomUUID(),
            diarizationRunId: id,
            serviceRunId: existing.serviceRunId,
            recordingId: existing.recordingId,
            speakerClusterId: turn.speakerClusterId,
            source: 'reviewer',
            stale: true,
            transcriptSegmentIdsJson: JSON.stringify(turn.transcriptSegmentIds),
            startServiceUs: turn.startServiceUs,
            endServiceUs: turn.endServiceUs,
            overlap: turn.overlap,
            gapAfterUs: turn.gapAfterUs,
            confidence: turn.confidence,
            notes: turn.notes,
            createdAt: now
          })
          .run()
      }
    }

    tx.update(diarizationRuns)
      .set({
        status: input.status,
        failureReason: input.failureReason ?? null,
        endedAt: now
      })
      .where(eq(diarizationRuns.id, id))
      .run()
  })

  const row = db.select().from(diarizationRuns).where(eq(diarizationRuns.id, id)).get()
  if (!row) throw new Error('Diarization run vanished after complete')
  return mapRun(row)
}

export async function listDiarizationRunsForService(
  serviceRunId: string
): Promise<DiarizationRun[]> {
  const db = getDb()
  return db
    .select()
    .from(diarizationRuns)
    .where(eq(diarizationRuns.serviceRunId, serviceRunId))
    .orderBy(asc(diarizationRuns.version))
    .all()
    .map(mapRun)
}

export async function getLatestDiarizationRun(
  serviceRunId: string
): Promise<DiarizationRun | null> {
  const db = getDb()
  const row = db
    .select()
    .from(diarizationRuns)
    .where(
      and(
        eq(diarizationRuns.serviceRunId, serviceRunId),
        eq(diarizationRuns.versionStatus, 'CURRENT')
      )
    )
    .orderBy(desc(diarizationRuns.version))
    .get()
  return row ? mapRun(row) : null
}

export async function getDiarizationRun(id: string): Promise<DiarizationRun | null> {
  const db = getDb()
  const row = db.select().from(diarizationRuns).where(eq(diarizationRuns.id, id)).get()
  return row ? mapRun(row) : null
}

export async function listClustersForRun(diarizationRunId: string): Promise<SpeakerCluster[]> {
  const db = getDb()
  return db
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.diarizationRunId, diarizationRunId))
    .orderBy(asc(speakerClusters.createdAt))
    .all()
    .map(mapCluster)
}

export async function listTurnsForRun(
  diarizationRunId: string,
  options?: { limit?: number; offset?: number; source?: DiarizationTurnSource }
): Promise<SpeakerTurn[]> {
  const db = getDb()
  let rows = db
    .select()
    .from(speakerTurns)
    .where(eq(speakerTurns.diarizationRunId, diarizationRunId))
    .orderBy(asc(speakerTurns.startServiceUs), asc(speakerTurns.createdAt))
    .all()

  if (options?.source) {
    rows = rows.filter((row) => row.source === options.source)
  }
  if (options?.offset !== undefined) {
    rows = rows.slice(options.offset)
  }
  if (options?.limit !== undefined) {
    rows = rows.slice(0, options.limit)
  }
  return rows.map(mapTurn)
}

export async function markTurnsStale(
  diarizationRunId: string,
  turnIds: readonly string[]
): Promise<number> {
  if (turnIds.length === 0) return 0
  const db = getDb()
  const result = db
    .update(speakerTurns)
    .set({ stale: true })
    .where(
      and(
        eq(speakerTurns.diarizationRunId, diarizationRunId),
        inArray(speakerTurns.id, [...turnIds])
      )
    )
    .run()
  return result.changes
}

/**
 * Explicit supersede without writing a new version. Used when the caller
 * wants to close the CURRENT version (e.g. deleted recording) but leave prior
 * evidence intact for VRS-278 lookup.
 */
export async function supersedeCurrentDiarizationRun(
  serviceRunId: string,
  reason?: string
): Promise<number> {
  const db = getDb()
  const now = new Date()

  const supersededRunIds = db
    .select({ id: diarizationRuns.id })
    .from(diarizationRuns)
    .where(
      and(
        eq(diarizationRuns.serviceRunId, serviceRunId),
        eq(diarizationRuns.versionStatus, 'CURRENT')
      )
    )
    .all()
    .map((row) => row.id)

  const result = db
    .update(diarizationRuns)
    .set({
      versionStatus: 'SUPERSEDED',
      status: 'SUPERSEDED',
      endedAt: now,
      failureReason: reason ?? null
    })
    .where(
      and(
        eq(diarizationRuns.serviceRunId, serviceRunId),
        eq(diarizationRuns.versionStatus, 'CURRENT')
      )
    )
    .run()

  await staleSuggestionsForRuns(supersededRunIds)
  return result.changes
}

/**
 * Cascade-safe delete of all diarization evidence for a service run. Used by
 * `purgeServiceUnderstandingForRun` + `deleteTranscriptForRun`.
 */
export async function purgeDiarizationForRun(
  serviceRunId: string
): Promise<{ runsDeleted: number; turnsDeleted: number; clustersDeleted: number }> {
  const db = getDb()
  return db.transaction((tx) => {
    // Collect run ids first so we can report deletions and cascade cleanly.
    const runIds = tx
      .select({ id: diarizationRuns.id })
      .from(diarizationRuns)
      .where(eq(diarizationRuns.serviceRunId, serviceRunId))
      .all()
      .map((row) => row.id)

    let turnsDeleted = 0
    let clustersDeleted = 0
    if (runIds.length > 0) {
      turnsDeleted = tx
        .delete(speakerTurns)
        .where(inArray(speakerTurns.diarizationRunId, runIds))
        .run().changes
      clustersDeleted = tx
        .delete(speakerClusters)
        .where(inArray(speakerClusters.diarizationRunId, runIds))
        .run().changes
    }
    // Also hard-remove any lingering speaker_turns keyed only by serviceRunId (defensive).
    turnsDeleted += tx
      .delete(speakerTurns)
      .where(eq(speakerTurns.serviceRunId, serviceRunId))
      .run().changes
    const runsDeleted = tx
      .delete(diarizationRuns)
      .where(eq(diarizationRuns.serviceRunId, serviceRunId))
      .run().changes
    return { runsDeleted, turnsDeleted, clustersDeleted }
  })
}

/**
 * Close any diarization runs left in RUNNING after process restart.
 *
 * Post-service diarization often runs after `endRun` has already set the
 * service run to ENDED. A crash mid-job would leave a CURRENT row stuck in
 * RUNNING forever if we only looked at INTERRUPTED service runs. On startup
 * there is no in-memory AbortController, so every RUNNING row is finalized as
 * FAILED / SUPERSEDED so a subsequent regenerate can open version N+1.
 */
export async function closeOpenDiarizationRunsForInterruptedRuns(): Promise<number> {
  const db = getDb()
  const now = new Date()

  const supersededRunIds = db
    .select({ id: diarizationRuns.id })
    .from(diarizationRuns)
    .where(eq(diarizationRuns.status, 'RUNNING'))
    .all()
    .map((row) => row.id)

  const result = db
    .update(diarizationRuns)
    .set({
      status: 'FAILED',
      versionStatus: 'SUPERSEDED',
      failureReason: 'interrupted',
      endedAt: now
    })
    .where(eq(diarizationRuns.status, 'RUNNING'))
    .run()

  await staleSuggestionsForRuns(supersededRunIds)
  return result.changes
}

/** Aggregate summary for operator IPC. */
export async function summarizeDiarizationRun(
  diarizationRunId: string
): Promise<DiarizationRunSummary | null> {
  const db = getDb()
  const run = db
    .select()
    .from(diarizationRuns)
    .where(eq(diarizationRuns.id, diarizationRunId))
    .get()
  if (!run) return null

  const clusters = db
    .select({ count: sql<number>`count(*)` })
    .from(speakerClusters)
    .where(eq(speakerClusters.diarizationRunId, diarizationRunId))
    .get()

  const turnRows = db
    .select({
      id: speakerTurns.id,
      source: speakerTurns.source,
      stale: speakerTurns.stale
    })
    .from(speakerTurns)
    .where(eq(speakerTurns.diarizationRunId, diarizationRunId))
    .all()

  let reviewerCount = 0
  let staleCount = 0
  for (const turn of turnRows) {
    if (turn.source === 'reviewer') reviewerCount += 1
    if (turn.stale) staleCount += 1
  }

  return {
    diarizationRunId,
    serviceRunId: run.serviceRunId,
    recordingId: run.recordingId,
    version: run.version,
    status: run.status as DiarizationRunStatus,
    versionStatus: run.versionStatus as DiarizationVersionStatus,
    clusterCount: clusters?.count ?? 0,
    turnCount: turnRows.length,
    reviewerTurnCount: reviewerCount,
    staleTurnCount: staleCount,
    createdAt: run.createdAt
  }
}

/**
 * Load reviewer-authored turns from the last CURRENT run for a service. Used
 * by rerun logic to decide preserve-vs-stale based on transcript contentHash.
 */
export async function listReviewerTurnsForCurrentRun(serviceRunId: string): Promise<SpeakerTurn[]> {
  const db = getDb()
  const current = db
    .select({ id: diarizationRuns.id })
    .from(diarizationRuns)
    .where(
      and(
        eq(diarizationRuns.serviceRunId, serviceRunId),
        eq(diarizationRuns.versionStatus, 'CURRENT')
      )
    )
    .orderBy(desc(diarizationRuns.version))
    .get()
  if (!current) return []
  return listTurnsForRun(current.id, { source: 'reviewer' })
}

/**
 * Load turns whose speakerClusterId is null (explicit unknown). Used in tests
 * and diagnostics to check adapter honesty (no fabricated attribution).
 */
export async function listUnknownTurns(diarizationRunId: string): Promise<SpeakerTurn[]> {
  const db = getDb()
  return db
    .select()
    .from(speakerTurns)
    .where(
      and(
        eq(speakerTurns.diarizationRunId, diarizationRunId),
        isNull(speakerTurns.speakerClusterId)
      )
    )
    .all()
    .map(mapTurn)
}

/** Analysis-run bookkeeping — thin wrapper used by tests + host. */
export async function attachAnalysisRunId(
  diarizationRunId: string,
  analysisRunId: string | null
): Promise<void> {
  const db = getDb()
  db.update(diarizationRuns)
    .set({ analysisRunId })
    .where(eq(diarizationRuns.id, diarizationRunId))
    .run()
}
