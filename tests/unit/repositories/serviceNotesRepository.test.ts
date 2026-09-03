import { eq } from 'drizzle-orm'
import { analysisRuns, serviceNoteVersions } from '../../../src/db/schema'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  acceptNotes,
  appendNoteOverride,
  buildAndPersistNotes,
  exportJson,
  exportMarkdown,
  getCurrentNotes,
  getNoteSummary,
  regenerateSection,
  revertToVersion
} from '../../../src/db/repositories/serviceNotesRepository'
import { buildAndPersistFacts } from '../../../src/db/repositories/serviceFactsRepository'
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
  if (/Romans\s+8:28/i.test(text)) {
    return {
      ok: true,
      value: { canonicalIds: ['ROM.8.28'], bookId: 'ROM', label: 'Romans 8:28' }
    }
  }
  return { ok: false, error: { code: 'malformed', message: 'no' } }
}

describe('serviceNotesRepository (VRS-225)', () => {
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
      title: 'Notes test',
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
        title: 'Romans 8:28'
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
    await buildAndPersistFacts(run.id, { parseReference })
    return run
  }

  it('persists DRAFT notes with hierarchical sections and analysis run', async () => {
    const run = await seedRun()
    const { version } = await buildAndPersistNotes(run.id, { recordAnalysisRun: true })

    expect(version.status).toBe('DRAFT')
    expect(version.version).toBe(1)
    expect(version.document.status).toBe('DRAFT')
    expect(version.document.sections.some((s) => s.level === 'CHUNK')).toBe(true)
    expect(version.document.sections.some((s) => s.level === 'SERVICE')).toBe(true)

    const claims = version.document.sections.flatMap((s) =>
      s.blocks.filter((b) => b.kind === 'claim')
    )
    expect(claims.length).toBeGreaterThan(0)

    const summary = await getNoteSummary(run.id)
    expect(summary?.status).toBe('DRAFT')
    expect(summary?.sectionCount).toBe(version.document.sections.length)

    const db = getDb()
    const analysis = db
      .select()
      .from(analysisRuns)
      .where(eq(analysisRuns.id, version.analysisRunId!))
      .get()
    expect(analysis?.status).toBe('COMPLETE')
  })

  it('accepts notes and keeps a single non-superseded version', async () => {
    const run = await seedRun()
    await buildAndPersistNotes(run.id)
    const accepted = await acceptNotes(run.id)
    expect(accepted.status).toBe('ACCEPTED')
    expect(accepted.document.status).toBe('ACCEPTED')

    const current = await getCurrentNotes(run.id)
    expect(current?.status).toBe('ACCEPTED')

    const versions = getDb()
      .select()
      .from(serviceNoteVersions)
      .where(eq(serviceNoteVersions.serviceRunId, run.id))
      .all()
    expect(versions.filter((v) => v.status !== 'SUPERSEDED')).toHaveLength(1)
  })

  it('regenerate preserves locked manual blocks and creates a new DRAFT version', async () => {
    const run = await seedRun()
    const { version: first } = await buildAndPersistNotes(run.id)
    const chunk = first.document.sections.find((s) => s.level === 'CHUNK')
    expect(chunk).toBeTruthy()

    await appendNoteOverride(run.id, {
      kind: 'lock_manual',
      targetSectionId: chunk!.id,
      payload: { text: 'Locked operator note' }
    })

    const { version: second } = await regenerateSection(run.id, [chunk!.id], {
      recordAnalysisRun: true
    })
    expect(second.version).toBe(2)
    expect(second.status).toBe('DRAFT')

    const manuals = second.document.sections
      .flatMap((s) => s.blocks)
      .filter((b) => b.kind === 'manual_locked')
    expect(
      manuals.some((b) => b.kind === 'manual_locked' && b.manual.text === 'Locked operator note')
    ).toBe(true)

    const versions = getDb()
      .select()
      .from(serviceNoteVersions)
      .where(eq(serviceNoteVersions.serviceRunId, run.id))
      .all()
    expect(versions).toHaveLength(2)
    expect(versions.filter((v) => v.status === 'SUPERSEDED')).toHaveLength(1)
    expect(versions.filter((v) => v.status !== 'SUPERSEDED')).toHaveLength(1)
  })

  it('abort leaves prior notes untouched', async () => {
    const run = await seedRun()
    await buildAndPersistNotes(run.id)
    const prior = await getCurrentNotes(run.id)
    expect(prior?.version).toBe(1)

    const controller = new AbortController()
    controller.abort()
    await expect(
      buildAndPersistNotes(run.id, { signal: controller.signal, recordAnalysisRun: true })
    ).rejects.toMatchObject({ name: 'AbortError' })

    const after = await getCurrentNotes(run.id)
    expect(after?.id).toBe(prior!.id)
    expect(after?.version).toBe(1)

    const versions = getDb()
      .select()
      .from(serviceNoteVersions)
      .where(eq(serviceNoteVersions.serviceRunId, run.id))
      .all()
    expect(versions).toHaveLength(1)
  })

  it('exports markdown/json and supports revert', async () => {
    const run = await seedRun()
    await buildAndPersistNotes(run.id)
    const md = await exportMarkdown(run.id)
    expect(md).toContain('Service notes')
    const json = await exportJson(run.id)
    expect(JSON.parse(json).serviceRunId).toBe(run.id)

    const chunk = (await getCurrentNotes(run.id))!.document.sections.find(
      (s) => s.level === 'CHUNK'
    )!
    await regenerateSection(run.id, [chunk.id])
    expect((await getCurrentNotes(run.id))!.version).toBe(2)

    const reverted = await revertToVersion(run.id, 1)
    expect(reverted.version).toBe(3)
    expect(reverted.status).toBe('DRAFT')
  })

  it('revert_section override restores a section from a prior version', async () => {
    const run = await seedRun()
    await buildAndPersistNotes(run.id)
    const v1 = await getCurrentNotes(run.id)
    expect(v1).not.toBeNull()
    const chunkV1 = v1!.document.sections.find((s) => s.level === 'CHUNK')!
    const originalClaim = chunkV1.blocks.find((b) => b.kind === 'claim')
    expect(originalClaim?.kind).toBe('claim')
    if (originalClaim?.kind !== 'claim') throw new Error('expected claim')

    // Create an immutable prior (v1 SUPERSEDED) and a new current DRAFT (v2).
    await regenerateSection(run.id, [chunkV1.id])
    const v2 = await getCurrentNotes(run.id)
    expect(v2?.version).toBe(2)
    const chunkV2 = v2!.document.sections.find((s) => s.level === 'CHUNK')!

    await appendNoteOverride(run.id, {
      kind: 'edit_claim',
      targetClaimId: originalClaim.claim.id,
      payload: { text: 'Mutated claim text' }
    })
    const edited = await getCurrentNotes(run.id)
    const editedClaim = edited!.document.sections
      .flatMap((s) => s.blocks)
      .find((b) => b.kind === 'claim' && b.claim.id === originalClaim.claim.id)
    expect(editedClaim?.kind).toBe('claim')
    if (editedClaim?.kind !== 'claim') throw new Error('expected claim')
    expect(editedClaim.claim.text).toBe('Mutated claim text')

    await appendNoteOverride(run.id, {
      kind: 'revert_section',
      targetSectionId: chunkV2.id,
      payload: { fromVersion: 1 }
    })

    const after = await getCurrentNotes(run.id)
    expect(after?.version).toBe(2)
    const restored = after!.document.sections.find((s) => s.id === chunkV2.id)!
    const restoredClaim = restored.blocks.find((b) => b.kind === 'claim')
    expect(restoredClaim?.kind).toBe('claim')
    if (restoredClaim?.kind !== 'claim') throw new Error('expected claim')
    expect(restoredClaim.claim.text).toBe(originalClaim.claim.text)
  })
})
