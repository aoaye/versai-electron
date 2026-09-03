import { eq, sql } from 'drizzle-orm'
import { bibleVerses, serviceEvents, serviceRuns } from '../../../src/db/schema'
import {
  append,
  appendBatch,
  discardRun,
  endRun,
  getOpenRun,
  list,
  markInterruptedOnStartup,
  startRun
} from '../../../src/db/repositories/serviceEventRepository'
import { clearServiceClock, getServiceClockStartedAt } from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('serviceEventRepository', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('starts a run with SERVICE_STARTED at sequence 1 and rejects a second ACTIVE run', async () => {
    const run = await startRun({
      title: 'Sunday AM',
      planId: 'plan-1',
      startSource: 'EXPLICIT'
    })
    expect(run.status).toBe('ACTIVE')
    expect(run.startSource).toBe('EXPLICIT')
    expect(getServiceClockStartedAt()).not.toBeNull()

    const events = await list(run.id)
    expect(events).toHaveLength(1)
    expect(events[0].sequence).toBe(1)
    expect(events[0].eventType).toBe('SERVICE_STARTED')
    expect(events[0].payload).toMatchObject({
      payloadVersion: 1,
      startSource: 'EXPLICIT',
      title: 'Sunday AM'
    })

    await expect(startRun({ title: 'Other', startSource: 'EXPLICIT' })).rejects.toThrow(
      /already active/i
    )
  })

  it('appends gap-free sequences and supports supersedes without mutating prior rows', async () => {
    const run = await startRun({ title: 'Live', startSource: 'FIRST_LIVE' })
    const [a, b] = await appendBatch(run.id, [
      {
        eventType: 'OPERATOR_ACTION',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, action: 'take' }
      },
      {
        eventType: 'SLIDE_DISPLAYED',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, slideId: 's1' }
      }
    ])
    expect(a.sequence).toBe(2)
    expect(b.sequence).toBe(3)

    const correction = await append(run.id, {
      eventType: 'SLIDE_DISPLAYED',
      source: 'OPERATOR',
      supersedesEventId: b.id,
      payload: { payloadVersion: 1, slideId: 's1-fixed' }
    })
    expect(correction.sequence).toBe(4)
    expect(correction.supersedesEventId).toBe(b.id)

    const prior = (await list(run.id)).find((e) => e.id === b.id)!
    expect(prior.payload).toMatchObject({ slideId: 's1' })

    const db = getDb()
    const count = db
      .select({ c: sql<number>`count(*)` })
      .from(serviceEvents)
      .get()
    expect(Number(count?.c)).toBe(4)
  })

  it('ends a run with SERVICE_ENDED and rejects further appends', async () => {
    const run = await startRun({ title: 'End me', startSource: 'EXPLICIT' })
    const ended = await endRun(run.id)
    expect(ended.status).toBe('ENDED')
    expect(ended.endedAt).toBeInstanceOf(Date)
    expect(getServiceClockStartedAt()).toBeNull()

    const events = await list(run.id)
    expect(events[events.length - 1].eventType).toBe('SERVICE_ENDED')

    await expect(
      append(run.id, {
        eventType: 'OPERATOR_ACTION',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, action: 'next' }
      })
    ).rejects.toThrow(/ACTIVE/i)
  })

  it('marks ACTIVE runs INTERRUPTED on startup without writing SERVICE_ENDED', async () => {
    const run = await startRun({ title: 'Crash', startSource: 'EXPLICIT' })
    await append(run.id, {
      eventType: 'OPERATOR_ACTION',
      source: 'OPERATOR',
      payload: { payloadVersion: 1, action: 'take' }
    })

    const changed = markInterruptedOnStartup()
    expect(changed).toBe(1)
    expect(getServiceClockStartedAt()).toBeNull()

    const open = await getOpenRun()
    expect(open?.id).toBe(run.id)
    expect(open?.status).toBe('INTERRUPTED')

    const events = await list(run.id)
    expect(events.map((e) => e.eventType)).toEqual(['SERVICE_STARTED', 'OPERATOR_ACTION'])
    expect(events.every((e) => e.eventType !== 'SERVICE_ENDED')).toBe(true)
  })

  it('discards interrupted runs and cascades events', async () => {
    const run = await startRun({ title: 'Discard', startSource: 'EXPLICIT' })
    markInterruptedOnStartup()
    await discardRun(run.id)

    const db = getDb()
    expect(db.select().from(serviceRuns).where(eq(serviceRuns.id, run.id)).get()).toBeUndefined()
    expect(
      db.select().from(serviceEvents).where(eq(serviceEvents.serviceRunId, run.id)).all()
    ).toHaveLength(0)
  })

  it('pages list by afterSequence deterministically', async () => {
    const run = await startRun({ title: 'Page', startSource: 'EXPLICIT' })
    await appendBatch(run.id, [
      {
        eventType: 'OPERATOR_ACTION',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, action: 'take' }
      },
      {
        eventType: 'OPERATOR_ACTION',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, action: 'next' }
      }
    ])
    const page = await list(run.id, { afterSequence: 1, limit: 1 })
    expect(page).toHaveLength(1)
    expect(page[0].sequence).toBe(2)
  })

  it('rejects starting while an INTERRUPTED run is still open', async () => {
    const run = await startRun({ title: 'Crash', startSource: 'EXPLICIT' })
    markInterruptedOnStartup()
    await expect(startRun({ title: 'New', startSource: 'FIRST_LIVE' })).rejects.toThrow(
      /interrupted/i
    )
    const open = await getOpenRun()
    expect(open?.id).toBe(run.id)
    expect(open?.status).toBe('INTERRUPTED')
  })

  it('ends an INTERRUPTED run at the last archived start_ms, not wall downtime', async () => {
    const startedAt = new Date(Date.now() - 60 * 60 * 1000)
    const run = await startRun({
      title: 'Ended later',
      startSource: 'EXPLICIT',
      startedAt
    })
    await append(run.id, {
      eventType: 'OPERATOR_ACTION',
      source: 'OPERATOR',
      startMs: 1_200,
      payload: { payloadVersion: 1, action: 'take' }
    })
    markInterruptedOnStartup()
    await endRun(run.id)
    const events = await list(run.id)
    const ended = events[events.length - 1]
    expect(ended.eventType).toBe('SERVICE_ENDED')
    expect(ended.startMs).toBe(1_200)
  })

  it('concurrent appends produce a gap-free unique sequence', async () => {
    const run = await startRun({ title: 'Concurrent', startSource: 'EXPLICIT' })
    const batches = Array.from({ length: 20 }, (_, i) =>
      append(run.id, {
        eventType: 'OPERATOR_ACTION',
        source: 'OPERATOR',
        payload: { payloadVersion: 1, action: 'next', detail: String(i) }
      })
    )
    await Promise.all(batches)
    const events = await list(run.id)
    const sequences = events.map((e) => e.sequence)
    expect(sequences).toEqual(Array.from({ length: sequences.length }, (_, i) => i + 1))
    expect(new Set(sequences).size).toBe(sequences.length)
  })

  it('migrates atop preexisting bible rows without altering them', async () => {
    createTestDatabase({ seedCanonical: true, preexistingBible: true })
    const db = getDb()
    const verseBefore = db.select().from(bibleVerses).all()
    expect(verseBefore).toHaveLength(1)

    await startRun({ title: 'With bible', startSource: 'EXPLICIT' })
    const verseAfter = db.select().from(bibleVerses).all()
    expect(verseAfter).toEqual(verseBefore)
  })

  it('accepts INTERPRETED lyric and phase events and rejects other INTERPRETED types', async () => {
    const run = await startRun({ title: 'Lyric follow', startSource: 'EXPLICIT' })
    const stored = await append(run.id, {
      eventType: 'SONG_POSITION_INFERRED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      confidence: 0.8,
      payload: {
        payloadVersion: 1,
        mode: 'TRACKING',
        policyVersion: 1,
        sourceEventIds: ['a', 'b'],
        slideId: 's1',
        lineId: 'l1',
        itemId: 'item-1',
        songId: 'song-1'
      }
    })
    expect(stored.dataLevel).toBe('INTERPRETED')
    expect(stored.eventType).toBe('SONG_POSITION_INFERRED')

    const phase = await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      confidence: 0.7,
      payload: {
        payloadVersion: 1,
        phase: 'WORSHIP',
        previousPhase: 'PRE_SERVICE',
        confidence: 0.7,
        evidenceIds: ['ev-1'],
        analysisRunId: 'analysis-1',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    expect(phase.eventType).toBe('SERVICE_PHASE_CHANGED')
    expect(phase.dataLevel).toBe('INTERPRETED')

    await expect(
      append(run.id, {
        eventType: 'OPERATOR_ACTION',
        dataLevel: 'INTERPRETED',
        source: 'SYSTEM',
        payload: { payloadVersion: 1, action: 'take' }
      })
    ).rejects.toThrow(/INTERPRETED|FACTUAL/i)
  })
})
