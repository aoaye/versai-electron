import { eq } from 'drizzle-orm'
import {
  planActualAlignmentVersions,
  serviceFactVersions,
  serviceNoteVersions,
  servicePlanSnapshots,
  serviceTimelineVersions,
  topicDetectionVersions
} from '../../../src/db/schema'
import { startRun, append, endRun } from '../../../src/db/repositories/serviceEventRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import { buildAndPersistNotes } from '../../../src/db/repositories/serviceNotesRepository'
import { deleteTranscriptForRun } from '../../../src/db/repositories/transcriptRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'
import { clearServiceClock, setServiceClockPerfNow } from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('deleteTranscriptForRun derived purge (VRS-226)', () => {
  let perf = 0

  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    perf = 0
    setServiceClockPerfNow(() => perf)
  })

  afterEach(() => {
    clearServiceClock()
    setServiceClockPerfNow(null)
    closeActiveTestDatabase()
  })

  it('removes transcript and understanding versions so notes cannot be exported', async () => {
    const run = await startRun({ title: 'Purge', startSource: 'EXPLICIT' })
    await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      source: 'SYSTEM',
      startMs: 0,
      dataLevel: 'INTERPRETED',
      payload: {
        payloadVersion: 1,
        phase: 'SERMON',
        previousPhase: null,
        confidence: 0.9,
        evidenceIds: ['ev-1'],
        analysisRunId: 'ar-test',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    const session = await openOrGetTranscriptSession({
      serviceRunId: run.id,
      providerId: 'test',
      modelId: 'test',
      backendId: 'test',
      policyId: 'test',
      retentionMode: 'SAVE_LOCAL'
    })
    await appendCommittedSegment({
      sessionId: session.id,
      serviceRunId: run.id,
      text: 'God is faithful.',
      startServiceUs: 1_000_000,
      endServiceUs: 2_000_000,
      isFinal: true
    })
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    await buildAndPersistNotes(run.id)

    const beforeNotes = getDb()
      .select()
      .from(serviceNoteVersions)
      .where(eq(serviceNoteVersions.serviceRunId, run.id))
      .all()
    expect(beforeNotes.length).toBeGreaterThan(0)

    const result = await deleteTranscriptForRun(run.id)
    expect(result.segmentsDeleted).toBeGreaterThan(0)
    expect(result.derivedVersionsDeleted).toBeGreaterThan(0)

    expect(
      getDb()
        .select()
        .from(serviceNoteVersions)
        .where(eq(serviceNoteVersions.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
    expect(
      getDb()
        .select()
        .from(serviceTimelineVersions)
        .where(eq(serviceTimelineVersions.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
    expect(
      getDb()
        .select()
        .from(serviceFactVersions)
        .where(eq(serviceFactVersions.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
    expect(
      getDb()
        .select()
        .from(topicDetectionVersions)
        .where(eq(topicDetectionVersions.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
    expect(
      getDb()
        .select()
        .from(planActualAlignmentVersions)
        .where(eq(planActualAlignmentVersions.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
    expect(
      getDb()
        .select()
        .from(servicePlanSnapshots)
        .where(eq(servicePlanSnapshots.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
  })
})
