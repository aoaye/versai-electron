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

  it('migrates atop preexisting bible rows without altering them', async () => {
    createTestDatabase({ seedCanonical: false, preexistingBible: true })
    const db = getDb()
    const verseBefore = db.select().from(bibleVerses).all()
    expect(verseBefore).toHaveLength(1)

    await startRun({ title: 'With bible', startSource: 'EXPLICIT' })
    const verseAfter = db.select().from(bibleVerses).all()
    expect(verseAfter).toEqual(verseBefore)
  })
})
