import { eq } from 'drizzle-orm'
import { analysisRuns, serviceFactVersions } from '../../../src/db/schema'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendFactOverride,
  buildAndPersistFacts,
  getCurrentFactExtraction,
  getFactSummary,
  listFactConflicts,
  listFactOccurrences,
  regenerateFacts
} from '../../../src/db/repositories/serviceFactsRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'
import { clearServiceClock, setServiceClockPerfNow } from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import type { FactParseReference } from '../../../src/shared/serviceUnderstanding/facts'

const parseReference: FactParseReference = (text) => {
  if (/John\s+3:16/i.test(text)) {
    return {
      ok: true,
      value: { canonicalIds: ['JHN.3.16'], bookId: 'JHN', label: 'John 3:16' }
    }
  }
  if (/Romans\s+8:28/i.test(text)) {
    return {
      ok: true,
      value: { canonicalIds: ['ROM.8.28'], bookId: 'ROM', label: 'Romans 8:28' }
    }
  }
  return { ok: false, error: { code: 'malformed', message: 'no' } }
}

describe('serviceFactsRepository (VRS-224)', () => {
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

  async function seedRun(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({
      title: 'Facts test',
      startSource: 'EXPLICIT'
    })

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

    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 5_000,
      payload: {
        payloadVersion: 1,
        itemId: 'scripture-1',
        itemType: 'scripture',
        title: 'John 3:16'
      }
    })

    await append(run.id, {
      eventType: 'AGENDA_ITEM_DISPLAYED',
      source: 'OPERATOR',
      startMs: 5_000,
      payload: {
        payloadVersion: 1,
        itemId: 'scripture-1',
        itemType: 'scripture',
        title: 'John 3:16'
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
      text: 'He said "God is faithful always" and Romans 8:28. We will pray for the city tomorrow.',
      startServiceUs: 10_000_000,
      endServiceUs: 50_000_000,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null,
      language: 'en',
      confidence: 0.9
    })

    perf = 200_000
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    return run
  }

  it('persists facts with displayed not duplicated within a version', async () => {
    const run = await seedRun()
    const { extraction } = await buildAndPersistFacts(run.id, {
      recordAnalysisRun: true,
      parseReference
    })

    expect(extraction.version).toBe(1)
    const displayed = extraction.occurrences.filter((o) => o.kind === 'DISPLAYED_SCRIPTURE')
    // Two identical display events at same start → one semantic occurrence
    expect(displayed).toHaveLength(1)
    expect(displayed[0]!.status).toBe('CONFIRMED')
    expect(displayed[0]!.source).toBe('FACTUAL')

    const quotes = extraction.occurrences.filter((o) => o.kind === 'EXACT_QUOTE')
    expect(quotes.length).toBeGreaterThanOrEqual(1)
    expect(quotes[0]!.payload.quoteText).toBe('God is faithful always')

    const summary = await getFactSummary(run.id)
    expect(summary?.occurrenceCount).toBe(extraction.occurrences.length)
    expect(summary?.displayedCount).toBeGreaterThanOrEqual(1)

    const db = getDb()
    const analysis = db
      .select()
      .from(analysisRuns)
      .where(eq(analysisRuns.id, extraction.analysisRunId!))
      .get()
    expect(analysis?.status).toBe('COMPLETE')
  })

  it('regenerate creates a new version without duplicating displayed semantics', async () => {
    const run = await seedRun()
    await buildAndPersistFacts(run.id, { parseReference })
    const first = await getCurrentFactExtraction(run.id)
    expect(first?.version).toBe(1)

    const action = first!.occurrences.find((o) => o.kind === 'ACTION_ITEM')
    expect(action).toBeTruthy()
    await appendFactOverride(run.id, {
      kind: 'confirm',
      targetOccurrenceIds: [action!.id]
    })

    const { extraction } = await regenerateFacts(run.id, { parseReference })
    expect(extraction.version).toBe(2)

    const displayed = extraction.occurrences.filter((o) => o.kind === 'DISPLAYED_SCRIPTURE')
    expect(displayed).toHaveLength(1)

    const confirmed = extraction.occurrences.filter(
      (o) => o.kind === 'ACTION_ITEM' && o.status === 'CONFIRMED'
    )
    expect(confirmed.length).toBeGreaterThanOrEqual(1)

    const versions = getDb()
      .select()
      .from(serviceFactVersions)
      .where(eq(serviceFactVersions.serviceRunId, run.id))
      .all()
    expect(versions).toHaveLength(2)
    expect(versions.filter((v) => v.status === 'CURRENT')).toHaveLength(1)
    expect(versions.filter((v) => v.status === 'SUPERSEDED')).toHaveLength(1)

    const page = await listFactOccurrences(extraction.id, { limit: 50 })
    expect(page.length).toBe(extraction.occurrences.length)

    const conflicts = await listFactConflicts(extraction.id)
    expect(Array.isArray(conflicts)).toBe(true)
  })
})
