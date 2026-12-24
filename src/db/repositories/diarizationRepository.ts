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
import { getArchivedServiceSummary } from './serviceArchiveRepository'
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
  /** Override persisted profileId on completion (e.g. runtime fallback to baseline). */
  profileId?: DiarizationProfileId
  /** Override persisted configVersion on completion to match executed adapter. */
  configVersion?: string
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
        endedAt: now,
        ...(input.profileId !== undefined ? { profileId: input.profileId } : {}),
        ...(input.configVersion !== undefined ? { configVersion: input.configVersion } : {})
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

// -------------------- Reviewer mutations (VRS-278) --------------------

/**
 * Reviewer edits never mutate transcript segments, live state, or the
 * anonymous adapter output. They insert new `reviewer`-source turns and mark
 * the originals as stale so the assignment chain (VRS-277) can still resolve.
 *
 * `stale = true` on a reviewer turn means an edit has replaced it (split /
 * merged / boundary-corrected) and it should be hidden from the primary UI
 * but preserved for citation stability.
 */

async function loadTurn(id: string): Promise<typeof speakerTurns.$inferSelect | null> {
  const db = getDb()
  const row = db.select().from(speakerTurns).where(eq(speakerTurns.id, id)).get()
  return row ?? null
}

export interface SplitTurnInput {
  /** Turn to split. Must belong to a CURRENT diarization run. */
  turnId: string
  /** Boundary between the two halves, in service microseconds. */
  boundaryServiceUs: number
  /**
   * Optional split of transcript segments between the two halves. Reviewer
   * chooses which segment ids stay with the first half; the rest go to the
   * second half. Omit to keep the original set on the first half.
   */
  firstHalfTranscriptSegmentIds?: readonly string[]
  /** Optional reviewer note excerpt on the resulting turns. */
  notes?: string | null
}

/**
 * Split one turn into two reviewer turns at `boundaryServiceUs`. The original
 * row is marked `stale` and two new `reviewer`-source rows are inserted with
 * the same cluster attribution. Transcript segments are re-partitioned by the
 * caller's whitelist.
 */
export async function splitTurn(input: SplitTurnInput): Promise<{
  originalTurnId: string
  reviewerTurns: SpeakerTurn[]
}> {
  const existing = await loadTurn(input.turnId)
  if (!existing) throw new Error(`Turn not found: ${input.turnId}`)
  if (existing.stale) throw new Error('Turn is already stale — refresh before editing')
  if (existing.startServiceUs == null || existing.endServiceUs == null) {
    throw new Error('Turn must have start and end times to split')
  }
  if (
    input.boundaryServiceUs <= existing.startServiceUs ||
    input.boundaryServiceUs >= existing.endServiceUs
  ) {
    throw new Error('Split boundary must lie strictly inside the turn')
  }

  let originalSegmentIds: string[] = []
  try {
    const parsed = JSON.parse(existing.transcriptSegmentIdsJson) as unknown
    if (Array.isArray(parsed)) {
      originalSegmentIds = parsed.filter((v): v is string => typeof v === 'string')
    }
  } catch {
    originalSegmentIds = []
  }

  const firstIds = new Set<string>(input.firstHalfTranscriptSegmentIds ?? originalSegmentIds)
  const firstSegments = originalSegmentIds.filter((id) => firstIds.has(id))
  const secondSegments = originalSegmentIds.filter((id) => !firstIds.has(id))

  const db = getDb()
  const now = new Date()
  const firstId = randomUUID()
  const secondId = randomUUID()

  db.transaction((tx) => {
    tx.update(speakerTurns).set({ stale: true }).where(eq(speakerTurns.id, existing.id)).run()

    tx.insert(speakerTurns)
      .values({
        id: firstId,
        diarizationRunId: existing.diarizationRunId,
        serviceRunId: existing.serviceRunId,
        recordingId: existing.recordingId,
        speakerClusterId: existing.speakerClusterId,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(firstSegments),
        startServiceUs: existing.startServiceUs,
        endServiceUs: input.boundaryServiceUs,
        overlap: Boolean(existing.overlap),
        gapAfterUs: null,
        confidence: existing.confidence ?? null,
        notes: input.notes ?? existing.notes ?? null,
        createdAt: now
      })
      .run()

    tx.insert(speakerTurns)
      .values({
        id: secondId,
        diarizationRunId: existing.diarizationRunId,
        serviceRunId: existing.serviceRunId,
        recordingId: existing.recordingId,
        speakerClusterId: existing.speakerClusterId,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(secondSegments),
        startServiceUs: input.boundaryServiceUs,
        endServiceUs: existing.endServiceUs,
        overlap: Boolean(existing.overlap),
        gapAfterUs: existing.gapAfterUs ?? null,
        confidence: existing.confidence ?? null,
        notes: input.notes ?? existing.notes ?? null,
        createdAt: now
      })
      .run()
  })

  const first = db.select().from(speakerTurns).where(eq(speakerTurns.id, firstId)).get()
  const second = db.select().from(speakerTurns).where(eq(speakerTurns.id, secondId)).get()
  if (!first || !second) throw new Error('splitTurn failed to persist reviewer turns')
  return {
    originalTurnId: existing.id,
    reviewerTurns: [mapTurn(first), mapTurn(second)]
  }
}

export interface MergeTurnsInput {
  /** Ordered turn ids to merge. Must be same diarization run + adjacent by time. */
  turnIds: readonly string[]
  /** Optional cluster override for the merged reviewer turn. */
  speakerClusterId?: string | null
  /** Optional reviewer note excerpt on the resulting turn. */
  notes?: string | null
}

/**
 * Merge N adjacent turns into a single reviewer turn spanning the earliest
 * start to the latest end. Originals are marked stale; the merged turn
 * inherits the cluster of the first (or the caller's override) and the union
 * of transcript segment ids. Never touches transcript prose.
 */
export async function mergeTurns(input: MergeTurnsInput): Promise<SpeakerTurn> {
  if (input.turnIds.length < 2) throw new Error('mergeTurns requires at least two turns')
  const db = getDb()

  const rows = db
    .select()
    .from(speakerTurns)
    .where(inArray(speakerTurns.id, [...input.turnIds]))
    .all()
  if (rows.length !== input.turnIds.length) {
    throw new Error('One or more turns not found for merge')
  }
  const first = rows[0]!
  for (const row of rows) {
    if (row.diarizationRunId !== first.diarizationRunId) {
      throw new Error('mergeTurns turns must share a diarization run')
    }
    if (row.stale) throw new Error(`Turn ${row.id} is already stale`)
  }

  const sorted = [...rows].sort((a, b) => {
    const aStart = a.startServiceUs ?? Number.MAX_SAFE_INTEGER
    const bStart = b.startServiceUs ?? Number.MAX_SAFE_INTEGER
    return aStart - bStart
  })

  // Require temporal adjacency: each turn's end must equal the next start.
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const cur = sorted[i]!
    const next = sorted[i + 1]!
    if (cur.endServiceUs == null || next.startServiceUs == null) {
      throw new Error('mergeTurns requires timed turns with start/end service µs')
    }
    if (cur.endServiceUs !== next.startServiceUs) {
      throw new Error('mergeTurns requires temporally adjacent turns')
    }
  }

  // Refuse merges that would swallow an intervening non-stale turn.
  const spanStart = sorted[0]!.startServiceUs
  const spanEnd = sorted[sorted.length - 1]!.endServiceUs
  if (spanStart != null && spanEnd != null) {
    const selectedIds = new Set(sorted.map((r) => r.id))
    const siblings = db
      .select()
      .from(speakerTurns)
      .where(eq(speakerTurns.diarizationRunId, first.diarizationRunId))
      .all()
    for (const sibling of siblings) {
      if (selectedIds.has(sibling.id) || sibling.stale) continue
      if (sibling.startServiceUs == null || sibling.endServiceUs == null) continue
      const overlapsSpan = sibling.startServiceUs < spanEnd && sibling.endServiceUs > spanStart
      if (overlapsSpan) {
        throw new Error('mergeTurns refuses to swallow intervening turns')
      }
    }
  }

  const startServiceUs = sorted[0]!.startServiceUs
  const endServiceUs = sorted[sorted.length - 1]!.endServiceUs
  const gapAfterUs = sorted[sorted.length - 1]!.gapAfterUs ?? null

  const segmentIds: string[] = []
  const seen = new Set<string>()
  for (const row of sorted) {
    try {
      const parsed = JSON.parse(row.transcriptSegmentIdsJson) as unknown
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && !seen.has(id)) {
            seen.add(id)
            segmentIds.push(id)
          }
        }
      }
    } catch {
      /* tolerate malformed */
    }
  }

  const overlap = sorted.some((row) => Boolean(row.overlap))
  const clusterId =
    input.speakerClusterId !== undefined
      ? input.speakerClusterId
      : (sorted[0]!.speakerClusterId ?? null)

  const now = new Date()
  const mergedId = randomUUID()
  db.transaction((tx) => {
    for (const row of sorted) {
      tx.update(speakerTurns).set({ stale: true }).where(eq(speakerTurns.id, row.id)).run()
    }
    tx.insert(speakerTurns)
      .values({
        id: mergedId,
        diarizationRunId: first.diarizationRunId,
        serviceRunId: first.serviceRunId,
        recordingId: first.recordingId,
        speakerClusterId: clusterId,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(segmentIds),
        startServiceUs,
        endServiceUs,
        overlap,
        gapAfterUs,
        confidence: null,
        notes: input.notes ?? null,
        createdAt: now
      })
      .run()
  })

  const merged = db.select().from(speakerTurns).where(eq(speakerTurns.id, mergedId)).get()
  if (!merged) throw new Error('mergeTurns failed to persist reviewer turn')
  return mapTurn(merged)
}

export interface RelabelClusterInput {
  /** Cluster to relabel. Must be anonymous (label check enforced). */
  clusterId: string
  /** New anonymous label. Enforced by `assertAnonymousClusterLabel`. */
  label: string
}

/**
 * Rename an anonymous cluster label. Identity is never written — the label
 * regex refuses anything outside `unknown | speaker_* | cluster_*`. The
 * reviewer surface is expected to prefer human display via
 * `SpeakerAssignment` / `Person`, not the cluster label itself.
 */
export async function relabelCluster(input: RelabelClusterInput): Promise<SpeakerCluster> {
  assertAnonymousClusterLabel(input.label)
  const db = getDb()
  const existing = db
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.id, input.clusterId))
    .get()
  if (!existing) throw new Error(`Cluster not found: ${input.clusterId}`)
  db.update(speakerClusters)
    .set({ label: input.label })
    .where(eq(speakerClusters.id, input.clusterId))
    .run()
  const updated = db
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.id, input.clusterId))
    .get()
  if (!updated) throw new Error('Relabelled cluster vanished')
  return mapCluster(updated)
}

export interface CorrectBoundaryInput {
  turnId: string
  startServiceUs?: number
  endServiceUs?: number
  gapAfterUs?: number | null
  /**
   * When true, mark the turn as `reviewer`-source (append a shadow reviewer
   * row and stale the original). When false (default), edit in place — used
   * by tests that verify raw persistence without full reviewer rewrite.
   */
  writeAsReviewerTurn?: boolean
}

/**
 * Adjust the start/end/gap of a turn. Reviewer-source turns are edited in
 * place; auto turns get a `reviewer` shadow row that supersedes them. Never
 * touches transcript prose or Live state.
 */
export async function correctBoundary(input: CorrectBoundaryInput): Promise<SpeakerTurn> {
  const existing = await loadTurn(input.turnId)
  if (!existing) throw new Error(`Turn not found: ${input.turnId}`)
  if (existing.stale) throw new Error('Turn is already stale — refresh before editing')

  const newStart = input.startServiceUs ?? existing.startServiceUs
  const newEnd = input.endServiceUs ?? existing.endServiceUs
  if (newStart != null && newEnd != null && newStart >= newEnd) {
    throw new Error('Boundary start must be strictly less than end')
  }

  const db = getDb()
  const now = new Date()

  if (existing.source === 'reviewer' && !input.writeAsReviewerTurn) {
    db.update(speakerTurns)
      .set({
        startServiceUs: newStart,
        endServiceUs: newEnd,
        gapAfterUs: input.gapAfterUs === undefined ? existing.gapAfterUs : input.gapAfterUs
      })
      .where(eq(speakerTurns.id, existing.id))
      .run()
    const updated = db.select().from(speakerTurns).where(eq(speakerTurns.id, existing.id)).get()
    if (!updated) throw new Error('Boundary edit vanished')
    return mapTurn(updated)
  }

  // Auto or writeAsReviewerTurn=true: shadow reviewer row.
  const reviewerId = randomUUID()
  let segmentIds: string[] = []
  try {
    const parsed = JSON.parse(existing.transcriptSegmentIdsJson) as unknown
    if (Array.isArray(parsed)) {
      segmentIds = parsed.filter((v): v is string => typeof v === 'string')
    }
  } catch {
    segmentIds = []
  }

  db.transaction((tx) => {
    tx.update(speakerTurns).set({ stale: true }).where(eq(speakerTurns.id, existing.id)).run()
    tx.insert(speakerTurns)
      .values({
        id: reviewerId,
        diarizationRunId: existing.diarizationRunId,
        serviceRunId: existing.serviceRunId,
        recordingId: existing.recordingId,
        speakerClusterId: existing.speakerClusterId,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(segmentIds),
        startServiceUs: newStart,
        endServiceUs: newEnd,
        overlap: Boolean(existing.overlap),
        gapAfterUs:
          input.gapAfterUs === undefined ? (existing.gapAfterUs ?? null) : input.gapAfterUs,
        confidence: existing.confidence ?? null,
        notes: existing.notes ?? null,
        createdAt: now
      })
      .run()
  })

  const row = db.select().from(speakerTurns).where(eq(speakerTurns.id, reviewerId)).get()
  if (!row) throw new Error('correctBoundary failed to persist reviewer turn')
  return mapTurn(row)
}

export interface AssignTurnToClusterInput {
  turnId: string
  speakerClusterId: string | null
  notes?: string | null
}

/**
 * Change a turn's cluster attribution as a reviewer edit. Emits a new
 * reviewer row and stales the original — identity never lives on the turn.
 */
export async function assignTurnToCluster(input: AssignTurnToClusterInput): Promise<SpeakerTurn> {
  const existing = await loadTurn(input.turnId)
  if (!existing) throw new Error(`Turn not found: ${input.turnId}`)
  if (existing.stale) throw new Error('Turn is already stale — refresh before editing')
  if (input.speakerClusterId) {
    const db0 = getDb()
    const cluster = db0
      .select()
      .from(speakerClusters)
      .where(eq(speakerClusters.id, input.speakerClusterId))
      .get()
    if (!cluster) throw new Error(`Cluster not found: ${input.speakerClusterId}`)
    if (cluster.diarizationRunId !== existing.diarizationRunId) {
      throw new Error('Cluster must belong to the same diarization run as the turn')
    }
  }

  const db = getDb()
  const now = new Date()
  const reviewerId = randomUUID()
  let segmentIds: string[] = []
  try {
    const parsed = JSON.parse(existing.transcriptSegmentIdsJson) as unknown
    if (Array.isArray(parsed)) {
      segmentIds = parsed.filter((v): v is string => typeof v === 'string')
    }
  } catch {
    segmentIds = []
  }

  db.transaction((tx) => {
    tx.update(speakerTurns).set({ stale: true }).where(eq(speakerTurns.id, existing.id)).run()
    tx.insert(speakerTurns)
      .values({
        id: reviewerId,
        diarizationRunId: existing.diarizationRunId,
        serviceRunId: existing.serviceRunId,
        recordingId: existing.recordingId,
        speakerClusterId: input.speakerClusterId,
        source: 'reviewer',
        stale: false,
        transcriptSegmentIdsJson: JSON.stringify(segmentIds),
        startServiceUs: existing.startServiceUs,
        endServiceUs: existing.endServiceUs,
        overlap: Boolean(existing.overlap),
        gapAfterUs: existing.gapAfterUs ?? null,
        confidence: existing.confidence ?? null,
        notes: input.notes ?? existing.notes ?? null,
        createdAt: now
      })
      .run()
  })
  const row = db.select().from(speakerTurns).where(eq(speakerTurns.id, reviewerId)).get()
  if (!row) throw new Error('assignTurnToCluster failed to persist reviewer turn')
  return mapTurn(row)
}

export interface MergeClustersInput {
  sourceClusterId: string
  targetClusterId: string
}

/**
 * Merge all non-stale turns from `sourceClusterId` into `targetClusterId`
 * within the same diarization run (VRS-423). Preserves anonymous cluster
 * labels per `diarizationNoIdentityInvariant`.
 */
export async function mergeClusters(
  input: MergeClustersInput
): Promise<{ reassignedTurns: number }> {
  if (input.sourceClusterId === input.targetClusterId) {
    return { reassignedTurns: 0 }
  }
  const db = getDb()
  let reassignedTurns = 0
  db.transaction((tx) => {
    const source = tx
      .select()
      .from(speakerClusters)
      .where(eq(speakerClusters.id, input.sourceClusterId))
      .get()
    const target = tx
      .select()
      .from(speakerClusters)
      .where(eq(speakerClusters.id, input.targetClusterId))
      .get()
    if (!source) throw new Error(`Source cluster not found: ${input.sourceClusterId}`)
    if (!target) throw new Error(`Target cluster not found: ${input.targetClusterId}`)
    if (source.diarizationRunId !== target.diarizationRunId) {
      throw new Error('Clusters must belong to the same diarization run')
    }
    const res = tx
      .select()
      .from(diarizationRuns)
      .where(eq(diarizationRuns.id, source.diarizationRunId))
      .get()
    if (!res) throw new Error(`Diarization run not found: ${source.diarizationRunId}`)
    const archive = getArchivedServiceSummary(res.serviceRunId)?.summary
    if (archive?.tombstonedAt || archive?.lifecycleState === 'DELETED') {
      throw new Error('Cannot merge speakers on a deleted service')
    }
    const updateRes = tx
      .update(speakerTurns)
      // Preserve the model turn source for regeneration. A reassignment
      // is a reviewed attribution and must stay visible at overview scale.
      .set({
        speakerClusterId: target.id,
        notes: sql`coalesce(${speakerTurns.notes}, 'Speaker reassigned during review')`
      })
      .where(and(eq(speakerTurns.speakerClusterId, source.id), eq(speakerTurns.stale, false)))
      .run()
    reassignedTurns = updateRes.changes
    const remaining = tx
      .select({ id: speakerTurns.id })
      .from(speakerTurns)
      .where(and(eq(speakerTurns.speakerClusterId, target.id), eq(speakerTurns.stale, false)))
      .all().length
    tx.update(speakerClusters)
      .set({ sourceTurnCount: remaining })
      .where(eq(speakerClusters.id, target.id))
      .run()
    const sourceStillUsed = tx
      .select({ id: speakerTurns.id })
      .from(speakerTurns)
      .where(eq(speakerTurns.speakerClusterId, source.id))
      .all().length
    if (sourceStillUsed === 0) {
      tx.delete(speakerClusters).where(eq(speakerClusters.id, source.id)).run()
    } else {
      tx.update(speakerClusters)
        .set({ sourceTurnCount: 0 })
        .where(eq(speakerClusters.id, source.id))
        .run()
    }
  })
  return { reassignedTurns }
}

export interface SplitClusterFromTurnInput {
  turnId: string
  scope?: 'same_cluster' | 'all_following'
}

/**
 * Create a new anonymous `speaker_N` cluster and reassign the target turn
 * plus subsequent non-stale turns to it (VRS-423 "Split from here").
 */
export async function splitClusterFromTurn(
  input: SplitClusterFromTurnInput
): Promise<{ newCluster: SpeakerCluster; reassignedTurns: number }> {
  const db = getDb()
  const newClusterId = randomUUID()
  const now = new Date()
  const scope = input.scope ?? 'same_cluster'
  let reassignedTurns = 0

  db.transaction((tx) => {
    const target = tx.select().from(speakerTurns).where(eq(speakerTurns.id, input.turnId)).get()
    if (!target) throw new Error(`Turn not found: ${input.turnId}`)
    if (target.stale) throw new Error('Turn is already stale — refresh before editing')
    const archive = getArchivedServiceSummary(target.serviceRunId)?.summary
    if (archive?.tombstonedAt || archive?.lifecycleState === 'DELETED') {
      throw new Error('Cannot split speakers on a deleted service')
    }

    const existingClusters = tx
      .select()
      .from(speakerClusters)
      .where(eq(speakerClusters.diarizationRunId, target.diarizationRunId))
      .all()
    let maxIndex = 0
    for (const c of existingClusters) {
      const match = /^speaker_(\d+)$/.exec(c.label)
      if (match) {
        const n = Number.parseInt(match[1] ?? '0', 10)
        if (Number.isFinite(n) && n > maxIndex) maxIndex = n
      }
    }
    const label = `speaker_${maxIndex + 1}`
    assertAnonymousClusterLabel(label)

    const candidateTurns = tx
      .select()
      .from(speakerTurns)
      .where(
        and(
          eq(speakerTurns.diarizationRunId, target.diarizationRunId),
          eq(speakerTurns.stale, false)
        )
      )
      .all()
      .filter((t) => {
        const tStart = t.startServiceUs ?? 0
        const targetStart = target.startServiceUs ?? 0
        if (tStart < targetStart) return false
        if (tStart === targetStart && t.id !== target.id && scope === 'same_cluster') return false
        if (scope === 'same_cluster') {
          return t.speakerClusterId === target.speakerClusterId
        }
        return true
      })

    tx.insert(speakerClusters)
      .values({
        id: newClusterId,
        diarizationRunId: target.diarizationRunId,
        label,
        anonymous: true,
        sourceTurnCount: candidateTurns.length,
        createdAt: now
      })
      .run()

    const affectedClusterIds = new Set<string>()
    for (const turn of candidateTurns) {
      if (turn.speakerClusterId) affectedClusterIds.add(turn.speakerClusterId)
      tx.update(speakerTurns)
        .set({
          speakerClusterId: newClusterId,
          notes: turn.notes ?? 'Speaker reassigned during review'
        })
        .where(eq(speakerTurns.id, turn.id))
        .run()
      reassignedTurns += 1
    }

    for (const clusterId of affectedClusterIds) {
      const remainingCount = tx
        .select({ id: speakerTurns.id })
        .from(speakerTurns)
        .where(and(eq(speakerTurns.speakerClusterId, clusterId), eq(speakerTurns.stale, false)))
        .all().length
      tx.update(speakerClusters)
        .set({ sourceTurnCount: remainingCount })
        .where(eq(speakerClusters.id, clusterId))
        .run()
    }
  })

  const clusterRow = db
    .select()
    .from(speakerClusters)
    .where(eq(speakerClusters.id, newClusterId))
    .get()
  if (!clusterRow) throw new Error('splitClusterFromTurn failed to create cluster')
  return { newCluster: mapCluster(clusterRow), reassignedTurns }
}
