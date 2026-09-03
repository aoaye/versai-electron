import { eq } from 'drizzle-orm'
import {
  analysisRuns,
  serviceEvents,
  transcriptSegments,
  transcriptSessions
} from '../../../src/db/schema'
import {
  append,
  discardRun,
  endRun,
  list as listServiceEvents,
  markInterruptedOnStartup,
  startRun
} from '../../../src/db/repositories/serviceEventRepository'
import {
  appendCommittedSegment,
  appendCorrection,
  closeOpenSessionsForInterruptedRuns,
  closeTranscriptSession,
  completeAnalysisRun,
  deleteTranscriptForRun,
  exportSession,
  getSessionForRun,
  listAnalysisRuns,
  listSegments,
  openOrGetTranscriptSession,
  pruneSaveLocalTranscripts,
  purgeTranscriptPrivateContent,
  startAnalysisRun
} from '../../../src/db/repositories/transcriptRepository'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { getDb } from '../../../src/db/db'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'

describe('transcriptRepository (VRS-218)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('OFF retention refuses to open a session', async () => {
    const run = await startRun({ title: 'Off', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'live-asr',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'OFF'
    })
    expect(session).toBeNull()
  })

  it('appends immutable deltas with sequence and content hash; correction supersedes', async () => {
    const run = await startRun({ title: 'Live', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'live-asr',
      modelId: 'moonshine',
      backendId: 'moonshine-base',
      policyId: 'local-agreement-2',
      retentionMode: 'SESSION_ONLY'
    })
    expect(session).not.toBeNull()

    const a = await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'Hello ',
      startServiceUs: 1000,
      endServiceUs: 2000,
      hypothesisWindowStartMs: 0,
      hypothesisWindowEndMs: 2000
    })
    expect(a.sequence).toBe(1)
    expect(a.contentHash.length).toBeGreaterThan(0)

    const b = await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'world',
      startServiceUs: 2000,
      endServiceUs: 3000,
      hypothesisWindowStartMs: 2000,
      hypothesisWindowEndMs: 4000
    })
    expect(b.sequence).toBe(2)

    const correction = await appendCorrection({
      sessionId: session!.id,
      text: 'World!',
      supersedesSegmentId: b.id
    })
    expect(correction.sequence).toBe(3)
    expect(correction.supersedesSegmentId).toBe(b.id)

    const prior = (await listSegments(session!.id)).find((s) => s.id === b.id)!
    expect(prior.text).toBe('world')
  })

  it('SESSION_ONLY purge deletes segments and analysis but keeps service_events', async () => {
    const run = await startRun({ title: 'Session', startSource: 'EXPLICIT' })
    await append(run.id, {
      eventType: 'OPERATOR_ACTION',
      source: 'OPERATOR',
      payload: { payloadVersion: 1, action: 'take' }
    })

    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SESSION_ONLY'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'private',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    const analysis = await startAnalysisRun({
      serviceRunId: run.id,
      sessionId: session!.id,
      featureId: 'topic',
      taskId: 'topic.v1',
      sourceHashes: { seg: 'abc' }
    })
    await completeAnalysisRun(analysis.id, 'COMPLETE')

    const purge = await purgeTranscriptPrivateContent(run.id)
    expect(purge.segmentsDeleted).toBe(1)
    expect(purge.analysisDeleted).toBe(1)

    expect(await listSegments(session!.id)).toHaveLength(0)
    expect(await listAnalysisRuns(run.id)).toHaveLength(0)
    const purgedSession = await getSessionForRun(run.id)
    expect(purgedSession?.status).toBe('PURGED')

    const events = await listServiceEvents(run.id)
    expect(events.some((e) => e.eventType === 'OPERATOR_ACTION')).toBe(true)
    expect(events.some((e) => e.eventType === 'SERVICE_STARTED')).toBe(true)
  })

  it('endRun with SESSION_ONLY purges private content', async () => {
    const run = await startRun({ title: 'End', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SESSION_ONLY'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'gone soon',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })

    await endRun(run.id)
    expect(await listSegments(session!.id)).toHaveLength(0)
    expect((await getSessionForRun(run.id))?.status).toBe('PURGED')
  })

  it('SAVE_LOCAL retains after end; age prune removes old closed sessions', async () => {
    const run = await startRun({ title: 'Save', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'keep',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    await endRun(run.id)

    const afterEnd = await listSegments(session!.id)
    expect(afterEnd).toHaveLength(1)
    expect((await getSessionForRun(run.id))?.status).toBe('CLOSED')

    const db = getDb()
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
    db.update(transcriptSessions)
      .set({ endedAt: old })
      .where(eq(transcriptSessions.id, session!.id))
      .run()

    const prune = await pruneSaveLocalTranscripts({ retentionDays: 30 })
    expect(prune.sessionsPurged).toBe(1)
    expect(prune.segmentsDeleted).toBe(1)
    expect(await listSegments(session!.id)).toHaveLength(0)
  })

  it('SAVE_LOCAL size prune removes oldest closed sessions when over maxBytes', async () => {
    const runA = await startRun({ title: 'A', startSource: 'EXPLICIT' })
    const sessionA = await openOrGetTranscriptSession({
      serviceRunId: runA.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: sessionA!.id,
      serviceRunId: runA.id,
      text: 'aaaaaaaaaa',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    await endRun(runA.id)

    const runB = await startRun({ title: 'B', startSource: 'EXPLICIT' })
    const sessionB = await openOrGetTranscriptSession({
      serviceRunId: runB.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: sessionB!.id,
      serviceRunId: runB.id,
      text: 'bbbbbbbbbb',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    await endRun(runB.id)

    const prune = await pruneSaveLocalTranscripts({ retentionDays: 0, maxBytes: 15 })
    expect(prune.sessionsPurged).toBeGreaterThanOrEqual(1)
    expect(await listSegments(sessionA!.id)).toHaveLength(0)
    expect(await listSegments(sessionB!.id)).toHaveLength(1)
  })

  it('interrupt closes OPEN sessions without partial rows; SESSION_ONLY text remains until end', async () => {
    const run = await startRun({ title: 'Interrupt', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SESSION_ONLY'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'still here',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })

    markInterruptedOnStartup()
    const closed = await closeOpenSessionsForInterruptedRuns()
    expect(closed).toBe(1)
    expect((await getSessionForRun(run.id))?.status).toBe('CLOSED')
    expect(await listSegments(session!.id)).toHaveLength(1)

    await endRun(run.id)
    expect(await listSegments(session!.id)).toHaveLength(0)
    expect((await getSessionForRun(run.id))?.status).toBe('PURGED')
  })

  it('interrupt + SAVE_LOCAL retains segments after close; age prune can remove later', async () => {
    const run = await startRun({ title: 'SaveInterrupt', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'kept',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })

    markInterruptedOnStartup()
    await closeOpenSessionsForInterruptedRuns()
    expect(await listSegments(session!.id)).toHaveLength(1)
    expect((await getSessionForRun(run.id))?.status).toBe('CLOSED')
  })

  it('discardRun cascades transcript and analysis rows', async () => {
    const run = await startRun({ title: 'Discard', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'cascade',
      startServiceUs: 1,
      endServiceUs: 2,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null
    })
    await startAnalysisRun({
      serviceRunId: run.id,
      sessionId: session!.id,
      featureId: 'f',
      taskId: 't',
      sourceHashes: {}
    })

    await discardRun(run.id)

    const db = getDb()
    expect(db.select().from(transcriptSessions).all()).toHaveLength(0)
    expect(db.select().from(transcriptSegments).all()).toHaveLength(0)
    expect(db.select().from(analysisRuns).all()).toHaveLength(0)
    expect(db.select().from(serviceEvents).all()).toHaveLength(0)
  })

  it('exportSession returns session + segments without mutating rows', async () => {
    const run = await startRun({ title: 'Export', startSource: 'EXPLICIT' })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'p',
      modelId: 'm',
      backendId: 'b',
      policyId: 'local-agreement-2',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session!.id,
      serviceRunId: run.id,
      text: 'exported',
      startServiceUs: 5,
      endServiceUs: 6,
      hypothesisWindowStartMs: 0,
      hypothesisWindowEndMs: 10
    })
    await closeTranscriptSession(session!.id)

    const exported = await exportSession(session!.id)
    expect(exported.session.id).toBe(session!.id)
    expect(exported.segments).toHaveLength(1)
    expect(exported.segments[0].text).toBe('exported')

    const deleted = await deleteTranscriptForRun(run.id)
    expect(deleted.segmentsDeleted).toBe(1)
  })
})
