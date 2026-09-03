import type { ServiceEvent } from '../../../../src/shared/serviceEvents'
import type { StabilizedTranscriptSnapshot } from '../../../../src/shared/transcriptStabilization'
import type { TranscriptRetentionMode } from '../../../../src/shared/serviceTranscript'
import {
  feedPhaseRecognitionFactual,
  feedPhaseRecognitionTranscript,
  flushPhaseRecognitionPersists,
  getPhaseRecognitionSnapshot,
  preparePhaseRecognitionServiceEnding,
  setPhaseRecognitionHostForTests,
  stopPhaseRecognition
} from '../../../../src/main/serviceUnderstanding/phaseRecognitionHost'
import * as serviceEventRepository from '../../../../src/db/repositories/serviceEventRepository'
import { listAnalysisRuns } from '../../../../src/db/repositories/transcriptRepository'
import { clearServiceClock } from '../../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../../db/testDatabase'

const { append, list, startRun } = serviceEventRepository

let retentionMode: TranscriptRetentionMode = 'OFF'

jest.mock('../../../../src/main/store', () => ({
  getAppSettings: () => ({
    transcriptRetentionMode: retentionMode,
    transcriptRetentionDays: 30
  })
}))

jest.mock('../../../../src/main/windowManager', () => ({
  getMainWindow: () => null
}))

function factualEvent(
  partial: Pick<ServiceEvent, 'id' | 'serviceRunId' | 'eventType' | 'payload'> &
    Partial<ServiceEvent>
): ServiceEvent {
  return {
    sequence: 1,
    dataLevel: 'FACTUAL',
    source: 'SYSTEM',
    startMs: 0,
    endMs: null,
    observedAt: new Date(),
    confidence: null,
    parentEventId: null,
    supersedesEventId: null,
    createdAt: new Date(),
    ...partial
  }
}

describe('phaseRecognitionHost (VRS-220 Slice B)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    retentionMode = 'OFF'
    setPhaseRecognitionHostForTests(null)
  })

  afterEach(async () => {
    stopPhaseRecognition('test_teardown')
    await flushPhaseRecognitionPersists()
    setPhaseRecognitionHostForTests(null)
    closeActiveTestDatabase()
  })

  it('retention OFF: promotes in memory but writes no analysis_runs or SERVICE_PHASE_CHANGED', async () => {
    retentionMode = 'OFF'
    const run = await startRun({ title: 'Off', startSource: 'EXPLICIT' })
    const started = (await list(run.id))[0]!

    feedPhaseRecognitionFactual([started])
    await flushPhaseRecognitionPersists()

    const snap = getPhaseRecognitionSnapshot()
    expect(snap?.phase.phase).toBe('PRE_SERVICE')
    expect(await listAnalysisRuns(run.id)).toHaveLength(0)
    expect(
      (await list(run.id)).filter((e) => e.eventType === 'SERVICE_PHASE_CHANGED')
    ).toHaveLength(0)
  })

  it('retention SESSION_ONLY: promote creates analysis_run + INTERPRETED event; second supersedes', async () => {
    retentionMode = 'SESSION_ONLY'
    setPhaseRecognitionHostForTests({ policy: { minDwellUs: 0 } })

    const run = await startRun({ title: 'Session', startSource: 'EXPLICIT' })
    const started = (await list(run.id))[0]!

    feedPhaseRecognitionFactual([started])
    await flushPhaseRecognitionPersists()

    const analysis = await listAnalysisRuns(run.id)
    expect(analysis).toHaveLength(1)
    expect(analysis[0]?.featureId).toBe('service-understanding')
    expect(analysis[0]?.taskId).toBe('phase-recognition')
    expect(analysis[0]?.status).toBe('RUNNING')

    const phaseEvents = (await list(run.id)).filter((e) => e.eventType === 'SERVICE_PHASE_CHANGED')
    expect(phaseEvents).toHaveLength(1)
    expect(phaseEvents[0]?.dataLevel).toBe('INTERPRETED')
    const payload = phaseEvents[0]?.payload as {
      phase: string
      evidenceIds: string[]
      analysisRunId: string | null
    }
    expect(payload.phase).toBe('PRE_SERVICE')
    expect(payload.evidenceIds.length).toBeGreaterThan(0)
    expect(payload.analysisRunId).toBe(analysis[0]?.id)

    const song = await append(run.id, {
      eventType: 'SONG_STARTED',
      source: 'SYSTEM',
      startMs: 3_000,
      payload: { payloadVersion: 1, itemId: 'song-1', title: 'Worship song' }
    })
    feedPhaseRecognitionFactual([song])
    await flushPhaseRecognitionPersists()

    const after = (await list(run.id)).filter((e) => e.eventType === 'SERVICE_PHASE_CHANGED')
    expect(after).toHaveLength(2)
    expect(after[1]?.supersedesEventId).toBe(after[0]?.id)
    expect((after[1]?.payload as { phase: string }).phase).toBe('WORSHIP')
  })

  it('persist failure must not throw from feed APIs', async () => {
    retentionMode = 'SESSION_ONLY'
    const run = await startRun({ title: 'Fail', startSource: 'EXPLICIT' })
    const started = (await list(run.id))[0]!

    const appendSpy = jest
      .spyOn(serviceEventRepository, 'append')
      .mockRejectedValueOnce(new Error('persist boom'))

    expect(() => feedPhaseRecognitionFactual([started])).not.toThrow()
    await flushPhaseRecognitionPersists()
    appendSpy.mockRestore()
  })

  it('stop completes the analysis run under SAVE_LOCAL', async () => {
    retentionMode = 'SAVE_LOCAL'
    const run = await startRun({ title: 'Stop', startSource: 'EXPLICIT' })
    const started = (await list(run.id))[0]!

    feedPhaseRecognitionFactual([started])
    await flushPhaseRecognitionPersists()
    expect((await listAnalysisRuns(run.id))[0]?.status).toBe('RUNNING')

    stopPhaseRecognition('service_ended')
    await flushPhaseRecognitionPersists()

    expect((await listAnalysisRuns(run.id))[0]?.status).toBe('COMPLETE')
    expect(getPhaseRecognitionSnapshot()).toBeNull()
  })

  it('SESSION_ONLY stop purges analysis_runs even without a transcript session', async () => {
    retentionMode = 'SESSION_ONLY'
    const run = await startRun({ title: 'Purge', startSource: 'EXPLICIT' })
    feedPhaseRecognitionFactual([(await list(run.id))[0]!])
    await flushPhaseRecognitionPersists()
    expect(await listAnalysisRuns(run.id)).toHaveLength(1)

    stopPhaseRecognition('service_ended')
    await flushPhaseRecognitionPersists()

    expect(await listAnalysisRuns(run.id)).toHaveLength(0)
    expect(getPhaseRecognitionSnapshot()).toBeNull()
  })

  it('preparePhaseRecognitionServiceEnding transitions to OTHER with resolvable evidence id', async () => {
    retentionMode = 'SESSION_ONLY'
    setPhaseRecognitionHostForTests({ policy: { minDwellUs: 0 } })
    const run = await startRun({ title: 'Ending', startSource: 'EXPLICIT' })
    feedPhaseRecognitionFactual([(await list(run.id))[0]!])
    await flushPhaseRecognitionPersists()

    const ended = await serviceEventRepository.endRun(run.id, undefined, {
      afterServiceEndedWhileActive: async (endedEvent) => {
        preparePhaseRecognitionServiceEnding(run.id, endedEvent.id)
        await flushPhaseRecognitionPersists()
      }
    })
    expect(ended.status).toBe('ENDED')

    const phaseEvents = (await list(run.id)).filter((e) => e.eventType === 'SERVICE_PHASE_CHANGED')
    const other = phaseEvents.find((e) => (e.payload as { phase: string }).phase === 'OTHER')
    expect(other).toBeDefined()
    const endedFact = (await list(run.id)).find((e) => e.eventType === 'SERVICE_ENDED')
    expect((other?.payload as { evidenceIds: string[] }).evidenceIds).toContain(endedFact!.id)
  })

  it('SESSION_ONLY stop purges analysis_runs using explicit runId when host state is cleared', async () => {
    retentionMode = 'SESSION_ONLY'
    const run = await startRun({ title: 'Restart purge', startSource: 'EXPLICIT' })
    feedPhaseRecognitionFactual([(await list(run.id))[0]!])
    await flushPhaseRecognitionPersists()
    expect(await listAnalysisRuns(run.id)).toHaveLength(1)

    setPhaseRecognitionHostForTests(null) // simulate process restart / empty host
    stopPhaseRecognition('service_ended', run.id)
    await flushPhaseRecognitionPersists()

    expect(await listAnalysisRuns(run.id)).toHaveLength(0)
  })

  it('transcript revision with null revision is a no-op; revision scores without throwing', async () => {
    retentionMode = 'OFF'
    const run = await startRun({ title: 'Transcript', startSource: 'EXPLICIT' })
    feedPhaseRecognitionFactual([(await list(run.id))[0]!])

    const empty: StabilizedTranscriptSnapshot = {
      display: { committedText: '', provisionalTail: '' },
      retrieval: { committedText: '' },
      revision: null,
      policyId: 'local-agreement-2'
    }
    expect(() => feedPhaseRecognitionTranscript(empty)).not.toThrow()

    const withRev: StabilizedTranscriptSnapshot = {
      display: { committedText: 'let us pray together', provisionalTail: '' },
      retrieval: { committedText: 'let us pray together' },
      revision: { previousCommitted: '', committedText: 'let us pray together' },
      policyId: 'local-agreement-2'
    }
    expect(() => feedPhaseRecognitionTranscript(withRev)).not.toThrow()
    await flushPhaseRecognitionPersists()
  })

  it('skips INTERPRETED factual feed inputs', async () => {
    retentionMode = 'SESSION_ONLY'
    const run = await startRun({ title: 'Skip', startSource: 'EXPLICIT' })
    feedPhaseRecognitionFactual([
      factualEvent({
        id: 'interp-1',
        serviceRunId: run.id,
        eventType: 'SERVICE_PHASE_CHANGED',
        dataLevel: 'INTERPRETED',
        payload: {
          payloadVersion: 1,
          phase: 'SERMON',
          confidence: 0.9,
          evidenceIds: [],
          analysisRunId: null,
          recognizerVersion: 'phase-recognizer-v1',
          configVersion: 'phase-recognizer-v1-default'
        }
      })
    ])
    await flushPhaseRecognitionPersists()
    expect(await listAnalysisRuns(run.id)).toHaveLength(0)
  })
})
