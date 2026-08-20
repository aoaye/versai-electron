import { eq } from 'drizzle-orm'
import { clockMappingSegments, serviceRuns } from '../../../src/db/schema'
import {
  appendSegment,
  closeSegment,
  getActiveSegment,
  listByRun
} from '../../../src/db/repositories/clockMappingRepository'
import {
  discardRun,
  markInterruptedOnStartup,
  startRun
} from '../../../src/db/repositories/serviceEventRepository'
import { audioSampleAdapter } from '../../../src/shared/serviceClockAdapters'
import { closeAndOpenSegment } from '../../../src/shared/serviceClockMapping'
import {
  clearServiceClock,
  nowServiceUs,
  setServiceClockPerfNow,
  startServiceClock
} from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('clockMappingRepository', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
    setServiceClockPerfNow(null)
  })

  afterEach(() => {
    closeActiveTestDatabase()
    clearServiceClock()
    setServiceClockPerfNow(null)
  })

  it('appends segments and closes without mutating prior anchors', async () => {
    const run = await startRun({ title: 'Map', startSource: 'EXPLICIT' })
    const firstInput = audioSampleAdapter({
      serviceRunId: run.id,
      sourceId: 'bus-a',
      sampleAnchor: 0,
      sampleRate: 48_000,
      serviceUsAnchor: 0
    })
    const first = await appendSegment(firstInput)
    expect(first.observationEndUs).toBeNull()

    const { closed, opened } = closeAndOpenSegment(first, {
      closedAtServiceUs: 2_000_000,
      next: {
        sourceAnchor: 96_000,
        serviceUsAnchor: 2_000_000,
        discontinuityReason: 'SAMPLE_DROP',
        sampleRate: 48_000
      }
    })
    const closedRow = await closeSegment(first.id, closed.observationEndUs!)
    expect(closedRow.sourceAnchor).toBe(0)
    expect(closedRow.observationEndUs).toBe(2_000_000)

    const second = await appendSegment(opened)
    expect(second.supersedesSegmentId).toBe(first.id)
    expect(second.discontinuityReason).toBe('SAMPLE_DROP')

    const listed = await listByRun(run.id)
    expect(listed).toHaveLength(2)
    expect(listed[0].sourceAnchor).toBe(0)
    expect(listed[0].observationEndUs).toBe(2_000_000)

    const active = await getActiveSegment(run.id, 'AUDIO_SAMPLES', 'bus-a')
    expect(active?.id).toBe(second.id)
  })

  it('rejects a second open segment for the same source', async () => {
    const run = await startRun({ title: 'One open', startSource: 'EXPLICIT' })
    await appendSegment(
      audioSampleAdapter({
        serviceRunId: run.id,
        sourceId: 'bus-a',
        sampleAnchor: 0,
        sampleRate: 48_000,
        serviceUsAnchor: 0
      })
    )
    await expect(
      appendSegment(
        audioSampleAdapter({
          serviceRunId: run.id,
          sourceId: 'bus-a',
          sampleAnchor: 1000,
          sampleRate: 48_000,
          serviceUsAnchor: 1_000_000
        })
      )
    ).rejects.toThrow(/open mapping segment already exists/i)
  })

  it('cascades mapping rows when a service run is discarded', async () => {
    const run = await startRun({ title: 'Discard maps', startSource: 'EXPLICIT' })
    await appendSegment(
      audioSampleAdapter({
        serviceRunId: run.id,
        sourceId: 'x',
        sampleAnchor: 0,
        sampleRate: 48_000,
        serviceUsAnchor: 0
      })
    )
    markInterruptedOnStartup()
    await discardRun(run.id)

    const db = getDb()
    expect(db.select().from(serviceRuns).where(eq(serviceRuns.id, run.id)).get()).toBeUndefined()
    expect(
      db
        .select()
        .from(clockMappingSegments)
        .where(eq(clockMappingSegments.serviceRunId, run.id))
        .all()
    ).toHaveLength(0)
  })

  it('interrupted run does not resume the monotonic performance counter', async () => {
    let perf = 100
    setServiceClockPerfNow(() => perf)
    const run = await startRun({ title: 'Interrupt', startSource: 'EXPLICIT' })
    // startRun called startServiceClock with real perf; re-bind after start
    startServiceClock(run.id, Date.now())
    perf += 10_000
    expect(nowServiceUs()).toBe(10_000_000)

    const changed = markInterruptedOnStartup()
    expect(changed).toBe(1)
    expect(nowServiceUs()).toBeNull()

    perf += 99_000
    // Simulating a new process would start a new run only after discard/end.
    // Clock must stay cleared — no fabricated continuity.
    expect(nowServiceUs()).toBeNull()
  })
})
