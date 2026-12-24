import { and, asc, desc, eq, max, sql } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { getDb } from '../db'
import { analysisRuns, serviceRuns, transcriptSegments, transcriptSessions } from '../schema'
import { hashStringFnv1a } from '../../shared/textMeasurement/generatedPageHash'
import type {
  AnalysisRun,
  AnalysisRunStatus,
  AppendTranscriptCorrectionInput,
  StartAnalysisRunInput,
  TranscriptRetentionMode,
  TranscriptSegment,
  TranscriptSession,
  TranscriptSessionStatus
} from '../../shared/serviceTranscript'
import { purgeServiceUnderstandingForRun } from './serviceUnderstandingPurge'
import {
  cascadeArchiveSearchIndexesForRun,
  getArchivedServiceSummary
} from './serviceArchiveRepository'
import { replaceWordInText } from '../../shared/serviceReview/wordCorrection'

function mapSession(row: typeof transcriptSessions.$inferSelect): TranscriptSession {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    providerId: row.providerId,
    modelId: row.modelId,
    backendId: row.backendId,
    language: row.language ?? null,
    policyId: row.policyId,
    retentionMode: row.retentionMode as TranscriptRetentionMode,
    status: row.status as TranscriptSessionStatus,
    startedAt: row.startedAt,
    endedAt: row.endedAt ?? null,
    createdAt: row.createdAt
  }
}

function mapSegment(row: typeof transcriptSegments.$inferSelect): TranscriptSegment {
  return {
    id: row.id,
    sessionId: row.sessionId,
    serviceRunId: row.serviceRunId,
    sequence: row.sequence,
    text: row.text,
    contentHash: row.contentHash,
    startServiceUs: row.startServiceUs ?? null,
    endServiceUs: row.endServiceUs ?? null,
    hypothesisWindowStartMs: row.hypothesisWindowStartMs ?? null,
    hypothesisWindowEndMs: row.hypothesisWindowEndMs ?? null,
    language: row.language ?? null,
    confidence: row.confidence ?? null,
    supersedesSegmentId: row.supersedesSegmentId ?? null,
    createdAt: row.createdAt
  }
}

function mapAnalysis(row: typeof analysisRuns.$inferSelect): AnalysisRun {
  return {
    id: row.id,
    serviceRunId: row.serviceRunId,
    sessionId: row.sessionId ?? null,
    featureId: row.featureId,
    taskId: row.taskId,
    modelVersion: row.modelVersion ?? null,
    runtimeVersion: row.runtimeVersion ?? null,
    promptVersion: row.promptVersion ?? null,
    schemaVersion: row.schemaVersion ?? null,
    configVersion: row.configVersion ?? null,
    inputSegmentSequenceStart: row.inputSegmentSequenceStart ?? null,
    inputSegmentSequenceEnd: row.inputSegmentSequenceEnd ?? null,
    sourceHashesJson: row.sourceHashesJson,
    status: row.status as AnalysisRunStatus,
    failureReason: row.failureReason ?? null,
    startedAt: row.startedAt,
    endedAt: row.endedAt ?? null,
    createdAt: row.createdAt
  }
}

export async function openOrGetTranscriptSession(input: {
  serviceRunId: string
  providerId: string
  modelId: string
  backendId: string
  language?: string | null
  policyId: string
  retentionMode: TranscriptRetentionMode
}): Promise<TranscriptSession | null> {
  if (input.retentionMode === 'OFF') return null
  const db = getDb()
  const existing = db
    .select()
    .from(transcriptSessions)
    .where(
      and(
        eq(transcriptSessions.serviceRunId, input.serviceRunId),
        eq(transcriptSessions.status, 'OPEN')
      )
    )
    .orderBy(desc(transcriptSessions.startedAt))
    .get()
  if (existing) return mapSession(existing)

  const now = new Date()
  const id = randomUUID()
  db.insert(transcriptSessions)
    .values({
      id,
      serviceRunId: input.serviceRunId,
      providerId: input.providerId,
      modelId: input.modelId,
      backendId: input.backendId,
      language: input.language ?? null,
      policyId: input.policyId,
      retentionMode: input.retentionMode,
      status: 'OPEN',
      startedAt: now,
      endedAt: null,
      createdAt: now
    })
    .run()
  const row = db.select().from(transcriptSessions).where(eq(transcriptSessions.id, id)).get()
  if (!row) throw new Error('Failed to open transcript session')
  return mapSession(row)
}

export async function appendCommittedSegment(input: {
  sessionId: string
  serviceRunId: string
  text: string
  startServiceUs: number | null
  endServiceUs: number | null
  hypothesisWindowStartMs: number | null
  hypothesisWindowEndMs: number | null
  language?: string | null
  confidence?: number | null
  supersedesSegmentId?: string | null
}): Promise<TranscriptSegment> {
  if (!input.text) {
    throw new Error('Committed segment text must be non-empty')
  }
  const db = getDb()
  const session = db
    .select()
    .from(transcriptSessions)
    .where(eq(transcriptSessions.id, input.sessionId))
    .get()
  if (!session || session.status !== 'OPEN') {
    throw new Error('Transcript session is not open')
  }

  const now = new Date()
  return db.transaction((tx) => {
    const seqRow = tx
      .select({ maxSeq: max(transcriptSegments.sequence) })
      .from(transcriptSegments)
      .where(eq(transcriptSegments.sessionId, input.sessionId))
      .get()
    const sequence = (seqRow?.maxSeq ?? 0) + 1
    const id = randomUUID()
    const contentHash = hashStringFnv1a(input.text)
    tx.insert(transcriptSegments)
      .values({
        id,
        sessionId: input.sessionId,
        serviceRunId: input.serviceRunId,
        sequence,
        text: input.text,
        contentHash,
        startServiceUs: input.startServiceUs,
        endServiceUs: input.endServiceUs,
        hypothesisWindowStartMs: input.hypothesisWindowStartMs,
        hypothesisWindowEndMs: input.hypothesisWindowEndMs,
        language: input.language ?? null,
        confidence: input.confidence ?? null,
        supersedesSegmentId: input.supersedesSegmentId ?? null,
        createdAt: now
      })
      .run()
    const row = tx.select().from(transcriptSegments).where(eq(transcriptSegments.id, id)).get()
    if (!row) throw new Error('Failed to append transcript segment')
    return mapSegment(row)
  })
}

export async function appendCorrection(
  input: AppendTranscriptCorrectionInput
): Promise<TranscriptSegment> {
  const db = getDb()
  const prior = db
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.id, input.supersedesSegmentId))
    .get()
  if (!prior) throw new Error('Superseded segment not found')
  if (prior.sessionId !== input.sessionId) {
    throw new Error('Correction must target a segment in the same session')
  }
  return appendCommittedSegment({
    sessionId: input.sessionId,
    serviceRunId: prior.serviceRunId,
    text: input.text,
    startServiceUs: prior.startServiceUs,
    endServiceUs: prior.endServiceUs,
    hypothesisWindowStartMs: prior.hypothesisWindowStartMs,
    hypothesisWindowEndMs: prior.hypothesisWindowEndMs,
    language: input.language ?? prior.language,
    confidence: input.confidence ?? null,
    supersedesSegmentId: input.supersedesSegmentId
  })
}

export type SegmentTiming = Pick<
  TranscriptSegment,
  'id' | 'sequence' | 'contentHash' | 'startServiceUs' | 'endServiceUs' | 'supersedesSegmentId'
>

/** Link anonymous turns to a saved transcript without loading any words. */
export function listSavedSegmentTimings(sessionId: string): SegmentTiming[] {
  const { id, sequence, contentHash, startServiceUs, endServiceUs, supersedesSegmentId } =
    transcriptSegments
  return getDb()
    .select({ id, sequence, contentHash, startServiceUs, endServiceUs, supersedesSegmentId })
    .from(transcriptSegments)
    .innerJoin(transcriptSessions, eq(transcriptSessions.id, transcriptSegments.sessionId))
    .where(
      and(
        eq(transcriptSegments.sessionId, sessionId),
        eq(transcriptSessions.retentionMode, 'SAVE_LOCAL')
      )
    )
    .orderBy(asc(sequence))
    .all()
}

function segmentRows(sessionId: string): (typeof transcriptSegments.$inferSelect)[] {
  return getDb()
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.sessionId, sessionId))
    .orderBy(asc(transcriptSegments.sequence))
    .all()
}

export async function listSegments(
  sessionId: string,
  options?: { afterSequence?: number; limit?: number }
): Promise<TranscriptSegment[]> {
  let filtered = segmentRows(sessionId)
  if (options?.afterSequence !== undefined) {
    filtered = filtered.filter((r) => r.sequence > options.afterSequence!)
  }
  if (options?.limit !== undefined) {
    filtered = filtered.slice(0, options.limit)
  }
  return filtered.map((row) => ({ ...mapSegment(row), cleanedText: row.cleanedText }))
}

function latestSession(
  db: ReturnType<typeof getDb>,
  serviceRunId: string
): typeof transcriptSessions.$inferSelect | undefined {
  // Session timestamps have second precision, so break ties by insertion order.
  return db
    .select()
    .from(transcriptSessions)
    .where(eq(transcriptSessions.serviceRunId, serviceRunId))
    .orderBy(desc(transcriptSessions.startedAt), desc(sql`rowid`))
    .get()
}

export async function getSessionForRun(serviceRunId: string): Promise<TranscriptSession | null> {
  const row = latestSession(getDb(), serviceRunId)
  return row ? mapSession(row) : null
}

/** Commit one complete display pass only if its source snapshot is still current. */
export function saveTranscriptCleanup(
  serviceRunId: string,
  sessionId: string,
  changes: readonly { id: string; original: string; cleaned: string }[]
): void {
  getDb().transaction((tx) => {
    const session = latestSession(tx, serviceRunId)
    const archive = getArchivedServiceSummary(serviceRunId)?.summary
    const stale = new Error('Transcript cleanup is stale. Reload the transcript and try again.')
    if (
      session?.id !== sessionId ||
      session.status !== 'CLOSED' ||
      session.retentionMode !== 'SAVE_LOCAL' ||
      archive?.tombstonedAt ||
      archive?.lifecycleState === 'DELETED'
    )
      throw stale

    const { id, text, supersedesSegmentId } = transcriptSegments
    const rows = tx
      .select({ id, text, supersedesSegmentId, runId: transcriptSegments.serviceRunId })
      .from(transcriptSegments)
      .where(eq(transcriptSegments.sessionId, sessionId))
      .all()
    const superseded = new Set(rows.map((row) => row.supersedesSegmentId))
    const current = rows.filter((row) => !superseded.has(row.id))
    const byId = new Map(changes.map((change) => [change.id, change]))
    if (!current.length || current.length !== changes.length || byId.size !== changes.length)
      throw stale

    const update = tx
      .update(transcriptSegments)
      .set({ cleanedText: sql`${sql.placeholder('cleaned')}` })
      .where(eq(id, sql.placeholder('id')))
      .prepare()
    for (const row of current) {
      const change = byId.get(row.id)
      if (row.runId !== serviceRunId || change?.original !== row.text) throw stale
      if (update.run({ id: row.id, cleaned: change.cleaned }).changes !== 1) throw stale
    }
  })
}

export async function closeTranscriptSession(sessionId: string): Promise<TranscriptSession> {
  const db = getDb()
  const now = new Date()
  db.update(transcriptSessions)
    .set({ status: 'CLOSED', endedAt: now })
    .where(eq(transcriptSessions.id, sessionId))
    .run()
  const row = db.select().from(transcriptSessions).where(eq(transcriptSessions.id, sessionId)).get()
  if (!row) throw new Error('Transcript session not found')
  return mapSession(row)
}

/**
 * SESSION_ONLY cleanup: delete transcript segments + analysis runs for the run,
 * mark sessions PURGED. Does not touch service_events / service_runs.
 * Clears archive searchable derivatives before returning (VRS-269).
 */
export async function purgeTranscriptPrivateContent(serviceRunId: string): Promise<{
  segmentsDeleted: number
  analysisDeleted: number
}> {
  const db = getDb()
  const result = db.transaction((tx) => {
    const seg = tx
      .delete(transcriptSegments)
      .where(eq(transcriptSegments.serviceRunId, serviceRunId))
      .run()
    const analysis = tx
      .delete(analysisRuns)
      .where(eq(analysisRuns.serviceRunId, serviceRunId))
      .run()
    tx.update(transcriptSessions)
      .set({ status: 'PURGED', endedAt: new Date() })
      .where(eq(transcriptSessions.serviceRunId, serviceRunId))
      .run()
    // Clear private text columns are already gone with segment delete; sessions remain as audit shell.
    return {
      segmentsDeleted: seg.changes,
      analysisDeleted: analysis.changes
    }
  })
  // Cascade searchable archive indexes (idempotent if already cleared by understanding purge).
  cascadeArchiveSearchIndexesForRun(serviceRunId)
  return result
}

export async function startAnalysisRun(input: StartAnalysisRunInput): Promise<AnalysisRun> {
  const db = getDb()
  const now = new Date()
  const id = randomUUID()
  db.insert(analysisRuns)
    .values({
      id,
      serviceRunId: input.serviceRunId,
      sessionId: input.sessionId ?? null,
      featureId: input.featureId,
      taskId: input.taskId,
      modelVersion: input.modelVersion ?? null,
      runtimeVersion: input.runtimeVersion ?? null,
      promptVersion: input.promptVersion ?? null,
      schemaVersion: input.schemaVersion ?? null,
      configVersion: input.configVersion ?? null,
      inputSegmentSequenceStart: input.inputSegmentSequenceStart ?? null,
      inputSegmentSequenceEnd: input.inputSegmentSequenceEnd ?? null,
      sourceHashesJson: JSON.stringify(input.sourceHashes ?? {}),
      status: 'RUNNING',
      failureReason: null,
      startedAt: now,
      endedAt: null,
      createdAt: now
    })
    .run()
  const row = db.select().from(analysisRuns).where(eq(analysisRuns.id, id)).get()
  if (!row) throw new Error('Failed to start analysis run')
  return mapAnalysis(row)
}

export async function completeAnalysisRun(
  id: string,
  status: Exclude<AnalysisRunStatus, 'RUNNING'>,
  failureReason?: string | null
): Promise<AnalysisRun> {
  const db = getDb()
  const now = new Date()
  db.update(analysisRuns)
    .set({
      status,
      failureReason: failureReason ?? null,
      endedAt: now
    })
    .where(eq(analysisRuns.id, id))
    .run()
  const row = db.select().from(analysisRuns).where(eq(analysisRuns.id, id)).get()
  if (!row) throw new Error('Analysis run not found')
  return mapAnalysis(row)
}

export async function listAnalysisRuns(serviceRunId: string): Promise<AnalysisRun[]> {
  const db = getDb()
  return db
    .select()
    .from(analysisRuns)
    .where(eq(analysisRuns.serviceRunId, serviceRunId))
    .orderBy(asc(analysisRuns.startedAt))
    .all()
    .map(mapAnalysis)
}

export async function getLatestSegment(sessionId: string): Promise<TranscriptSegment | null> {
  const db = getDb()
  const row = db
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.sessionId, sessionId))
    .orderBy(desc(transcriptSegments.sequence))
    .get()
  return row ? mapSegment(row) : null
}

/**
 * After service runs are marked INTERRUPTED, close any OPEN transcript sessions
 * for those runs so SAVE_LOCAL age prune can apply. Does not purge SESSION_ONLY
 * private text (that still requires end/discard/delete).
 */
export async function closeOpenSessionsForInterruptedRuns(): Promise<number> {
  const db = getDb()
  const interrupted = db
    .select({ id: serviceRuns.id })
    .from(serviceRuns)
    .where(eq(serviceRuns.status, 'INTERRUPTED'))
    .all()
  if (interrupted.length === 0) return 0
  const now = new Date()
  let closed = 0
  for (const run of interrupted) {
    const result = db
      .update(transcriptSessions)
      .set({ status: 'CLOSED', endedAt: now })
      .where(
        and(eq(transcriptSessions.serviceRunId, run.id), eq(transcriptSessions.status, 'OPEN'))
      )
      .run()
    closed += result.changes
  }
  return closed
}

/** Local JSON export of session + segments (no upload). */
export async function exportSession(sessionId: string): Promise<{
  session: TranscriptSession
  segments: TranscriptSegment[]
  analysisRuns: AnalysisRun[]
}> {
  const db = getDb()
  const sessionRow = db
    .select()
    .from(transcriptSessions)
    .where(eq(transcriptSessions.id, sessionId))
    .get()
  if (!sessionRow) throw new Error('Transcript session not found')
  const session = mapSession(sessionRow)
  const segments = segmentRows(sessionId).map(mapSegment)
  const analysis = await listAnalysisRuns(session.serviceRunId)
  return { session, segments, analysisRuns: analysis }
}

/** Explicit operator delete of private transcript/analysis and derived understanding for a run. */
export async function deleteTranscriptForRun(serviceRunId: string): Promise<{
  segmentsDeleted: number
  analysisDeleted: number
  derivedVersionsDeleted: number
  archiveSearchCleared: boolean
  diarizationRunsDeleted: number
  diarizationTurnsDeleted: number
  diarizationClustersDeleted: number
}> {
  const derived = await purgeServiceUnderstandingForRun(serviceRunId)
  const transcript = await purgeTranscriptPrivateContent(serviceRunId)
  return {
    ...transcript,
    derivedVersionsDeleted: derived.derivedVersionsDeleted,
    archiveSearchCleared: derived.archiveSearchCleared,
    diarizationRunsDeleted: derived.diarizationRunsDeleted,
    diarizationTurnsDeleted: derived.diarizationTurnsDeleted,
    diarizationClustersDeleted: derived.diarizationClustersDeleted
  }
}

/**
 * SAVE_LOCAL age/size prune: purge private content for closed SAVE_LOCAL sessions
 * older than retentionDays and/or until total retained text bytes are under maxBytes.
 * Does not touch service_events. 0 days / 0 bytes disables that prune axis.
 */
export async function pruneSaveLocalTranscripts(options: {
  retentionDays: number
  maxBytes?: number
  nowMs?: number
}): Promise<{ sessionsPurged: number; segmentsDeleted: number; analysisDeleted: number }> {
  const nowMs = options.nowMs ?? Date.now()
  const db = getDb()
  const closedSaveLocal = db
    .select()
    .from(transcriptSessions)
    .where(eq(transcriptSessions.retentionMode, 'SAVE_LOCAL'))
    .all()
    .filter((row) => row.status !== 'PURGED' && row.status !== 'OPEN')
    .sort((a, b) => {
      const aEnd = (a.endedAt ?? a.startedAt).getTime()
      const bEnd = (b.endedAt ?? b.startedAt).getTime()
      return aEnd - bEnd
    })

  const toPurge = new Set<string>()

  if (options.retentionDays > 0) {
    const cutoff = nowMs - options.retentionDays * 24 * 60 * 60 * 1000
    for (const row of closedSaveLocal) {
      const end = row.endedAt ?? row.startedAt
      if (end.getTime() < cutoff) toPurge.add(row.serviceRunId)
    }
  }

  const maxBytes = options.maxBytes ?? 0
  if (maxBytes > 0) {
    let totalBytes = 0
    const byteByRun = new Map<string, number>()
    for (const row of closedSaveLocal) {
      if (toPurge.has(row.serviceRunId)) continue
      const segs = db
        .select()
        .from(transcriptSegments)
        .where(eq(transcriptSegments.serviceRunId, row.serviceRunId))
        .all()
      const bytes = segs.reduce(
        (sum, s) =>
          sum + Buffer.byteLength(s.text, 'utf8') + Buffer.byteLength(s.cleanedText ?? '', 'utf8'),
        0
      )
      byteByRun.set(row.serviceRunId, bytes)
      totalBytes += bytes
    }
    for (const row of closedSaveLocal) {
      if (totalBytes <= maxBytes) break
      if (toPurge.has(row.serviceRunId)) continue
      toPurge.add(row.serviceRunId)
      totalBytes -= byteByRun.get(row.serviceRunId) ?? 0
    }
  }

  let sessionsPurged = 0
  let segmentsDeleted = 0
  let analysisDeleted = 0
  for (const serviceRunId of toPurge) {
    const result = await purgeTranscriptPrivateContent(serviceRunId)
    sessionsPurged += 1
    segmentsDeleted += result.segmentsDeleted
    analysisDeleted += result.analysisDeleted
  }
  return { sessionsPurged, segmentsDeleted, analysisDeleted }
}

/**
 * Edit an already-persisted transcript segment's text in place (VRS-423).
 * Works on CLOSED sessions and when live `transcriptRetentionMode === 'OFF'`,
 * because it mutates existing retained evidence rather than opening new capture.
 */
export async function updateSegmentText(
  segmentId: string,
  text: string
): Promise<TranscriptSegment> {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('Transcript text cannot be empty')
  const db = getDb()
  const existing = db
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.id, segmentId))
    .get()
  if (!existing) throw new Error(`Transcript segment not found: ${segmentId}`)
  const archive = getArchivedServiceSummary(existing.serviceRunId)?.summary
  if (archive?.tombstonedAt || archive?.lifecycleState === 'DELETED') {
    throw new Error('Cannot edit transcript on a deleted service')
  }
  const contentHash = hashStringFnv1a(trimmed)
  db.update(transcriptSegments)
    .set({ text: trimmed, cleanedText: null, contentHash })
    .where(eq(transcriptSegments.id, segmentId))
    .run()
  const updated = db
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.id, segmentId))
    .get()
  if (!updated) throw new Error(`Transcript segment disappeared: ${segmentId}`)
  return mapSegment(updated)
}

/**
 * Replace all occurrences of a word/phrase across all segments in a persisted
 * transcript session (VRS-423). Returns the number of segments updated.
 */
export async function replaceTextInSession(input: {
  sessionId: string
  find: string
  replace: string
  wholeWord?: boolean
}): Promise<{ updatedCount: number; serviceRunId: string | null }> {
  const find = input.find.trim()
  const replace = input.replace.trim()
  if (!find || !replace) return { updatedCount: 0, serviceRunId: null }

  const db = getDb()
  const rows = db
    .select()
    .from(transcriptSegments)
    .where(eq(transcriptSegments.sessionId, input.sessionId))
    .all()
  if (rows.length === 0) return { updatedCount: 0, serviceRunId: null }
  const parentRunId = rows[0]?.serviceRunId
  if (parentRunId) {
    const archive = getArchivedServiceSummary(parentRunId)?.summary
    if (archive?.tombstonedAt || archive?.lifecycleState === 'DELETED') {
      throw new Error('Cannot edit transcript on a deleted service')
    }
  }

  let updatedCount = 0
  let serviceRunId: string | null = rows[0]?.serviceRunId ?? null
  db.transaction((tx) => {
    for (const row of rows) {
      serviceRunId = row.serviceRunId
      const { nextText } =
        input.wholeWord === false
          ? {
              nextText: row.text.replace(
                new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'),
                () => replace
              )
            }
          : replaceWordInText(row.text, find, replace)
      if (nextText !== row.text) {
        tx.update(transcriptSegments)
          .set({ text: nextText, cleanedText: null, contentHash: hashStringFnv1a(nextText) })
          .where(eq(transcriptSegments.id, row.id))
          .run()
        updatedCount += 1
      }
    }
  })
  return { updatedCount, serviceRunId }
}
