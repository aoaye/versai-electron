import type { TranscriptionHypothesis } from '../../../src/shared/transcription'
import type { StabilizedTranscriptSnapshot } from '../../../src/shared/transcriptStabilization'
import { persistStabilizedRevision } from '../../../src/main/transcription/transcriptPersistService'
import { endRun, getOpenRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import { getSessionForRun, listSegments } from '../../../src/db/repositories/transcriptRepository'
import {
  clearServiceClock,
  setServiceClockPerfNow,
  startServiceClock
} from '../../../src/db/serviceClock'
import { getDb } from '../../../src/db/db'
import { transcriptSessions } from '../../../src/db/schema'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import type { TranscriptRetentionMode } from '../../../src/shared/serviceTranscript'

let retentionMode: TranscriptRetentionMode = 'OFF'

jest.mock('../../../src/main/store', () => ({
  getAppSettings: () => ({
    transcriptRetentionMode: retentionMode,
    transcriptRetentionDays: 30
  })
}))

jest.mock('../../../src/main/transcription/transcriptionHost', () => ({
  getTranscriptionHost: () => ({
    getStatus: () => ({
      phase: 'running',
      backendId: 'moonshine-base',
      modelId: 'moonshine/base',
      policy: 'windowed',
      windowMs: 2000,
      profileId: 'p',
      hypothesisContract: 'sliding-window-merged',
      consumerTier: 'unified',
      error: null
    })
  })
}))

function hypothesis(partial?: Partial<TranscriptionHypothesis>): TranscriptionHypothesis {
  return {
    text: 'hello',
    kind: 'final',
    audioTimeMs: 1000,
    wallTimeMs: Date.now(),
    backendId: 'moonshine-base',
    profileId: 'p',
    hypothesisContract: 'sliding-window-merged',
    windowStartMs: 0,
    windowEndMs: 2000,
    hopMs: 500,
    ...partial
  }
}

function snapshotWithRevision(
  previousCommitted: string,
  committedText: string,
  provisionalTail = ''
): StabilizedTranscriptSnapshot {
  return {
    display: { committedText, provisionalTail },
    retrieval: { committedText },
    revision: { previousCommitted, committedText },
    policyId: 'local-agreement-2'
  }
}

describe('transcriptPersistService (VRS-218)', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    retentionMode = 'OFF'
  })

  afterEach(() => {
    setServiceClockPerfNow(null)
    closeActiveTestDatabase()
  })

  it('persists the capture span even when the recognition result arrives later', async () => {
    retentionMode = 'SAVE_LOCAL'
    const run = await startRun({ title: 'Capture clock', startSource: 'EXPLICIT' })
    let now = 0
    setServiceClockPerfNow(() => now)
    startServiceClock(run.id)
    now = 10_000
    const receipt = performance.timeOrigin + performance.now()
    await persistStabilizedRevision({
      hypothesis: hypothesis({ capturedStartMs: receipt - 5000, capturedEndMs: receipt - 3000 }),
      snapshot: snapshotWithRevision('', 'John chapter three')
    })
    const session = await getSessionForRun(run.id)
    const [segment] = await listSegments(session!.id)
    expect(segment.endServiceUs! - segment.startServiceUs!).toBe(2_000_000)
    expect(segment.startServiceUs).toBeGreaterThanOrEqual(4_990_000)
    expect(segment.endServiceUs).toBeLessThan(7_010_000)
  })

  it('writes nothing when retention is OFF', async () => {
    retentionMode = 'OFF'
    const run = await startRun({ title: 'Off', startSource: 'EXPLICIT' })
    await persistStabilizedRevision({
      hypothesis: hypothesis(),
      snapshot: snapshotWithRevision('', 'Hello world')
    })
    expect(await getSessionForRun(run.id)).toBeNull()
  })

  it('does not invent a run when transcription has no open service run', async () => {
    retentionMode = 'SESSION_ONLY'
    await persistStabilizedRevision({
      hypothesis: hypothesis(),
      snapshot: snapshotWithRevision('', 'orphan')
    })
    expect(getDb().select().from(transcriptSessions).all()).toHaveLength(0)
  })

  it('never persists when revision is null (provisional-only)', async () => {
    retentionMode = 'SAVE_LOCAL'
    const run = await startRun({ title: 'Prov', startSource: 'EXPLICIT' })
    await persistStabilizedRevision({
      hypothesis: hypothesis(),
      snapshot: {
        display: { committedText: '', provisionalTail: 'um' },
        retrieval: { committedText: '' },
        revision: null,
        policyId: 'local-agreement-2'
      }
    })
    expect(await getSessionForRun(run.id)).toBeNull()
  })

  it('persists committed delta only, not provisional tail', async () => {
    retentionMode = 'SESSION_ONLY'
    const run = await startRun({ title: 'Delta', startSource: 'EXPLICIT' })

    await persistStabilizedRevision({
      hypothesis: hypothesis({ windowStartMs: 0, windowEndMs: 2000 }),
      snapshot: snapshotWithRevision('', 'Hello ', 'world?')
    })
    await persistStabilizedRevision({
      hypothesis: hypothesis({ windowStartMs: 2000, windowEndMs: 4000 }),
      snapshot: snapshotWithRevision('Hello ', 'Hello world', '')
    })

    const session = await getSessionForRun(run.id)
    expect(session).not.toBeNull()
    expect(session!.providerId).toBe('moonshine-base')
    expect(session!.modelId).toBe('moonshine/base')

    const segments = await listSegments(session!.id)
    expect(segments).toHaveLength(2)
    expect(segments[0].text).toBe('Hello ')
    expect(segments[1].text).toBe('world')
    expect(segments.every((s) => !s.text.includes('?'))).toBe(true)
    expect(segments[0].hypothesisWindowStartMs).toBe(0)
    expect(segments[1].hypothesisWindowEndMs).toBe(4000)

    await endRun(run.id)
    expect(await listSegments(session!.id)).toHaveLength(0)
  })

  it('on rewrite, supersedes tip with full committed text', async () => {
    retentionMode = 'SAVE_LOCAL'
    await startRun({ title: 'Rewrite', startSource: 'EXPLICIT' })

    await persistStabilizedRevision({
      hypothesis: hypothesis(),
      snapshot: snapshotWithRevision('', 'Alpha')
    })
    await persistStabilizedRevision({
      hypothesis: hypothesis(),
      snapshot: snapshotWithRevision('Alpha', 'Beta')
    })

    const run = await getOpenRun()
    const session = await getSessionForRun(run!.id)
    const segments = await listSegments(session!.id)
    expect(segments).toHaveLength(2)
    expect(segments[0].text).toBe('Alpha')
    expect(segments[1].text).toBe('Beta')
    expect(segments[1].supersedesSegmentId).toBe(segments[0].id)
  })
})
