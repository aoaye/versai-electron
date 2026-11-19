import { eq } from 'drizzle-orm'
import { analysisRuns, serviceTimelineVersions } from '../../../src/db/schema'
import * as clockMappingRepository from '../../../src/db/repositories/clockMappingRepository'
import { audioSampleAdapter } from '../../../src/shared/serviceClockAdapters'
import { closeAndOpenSegment } from '../../../src/shared/serviceClockMapping'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendOverride,
  buildAndPersistTimeline,
  getCurrentTimeline,
  getCurrentTimelineVersion,
  getTimelineSummary,
  listTimelineConflicts,
  listTimelineSegments,
  regenerateTimeline
} from '../../../src/db/repositories/serviceTimelineRepository'
import { clearServiceClock } from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('serviceTimelineRepository', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false })
    clearServiceClock()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  async function seedEndedRunWithPhases(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({ title: 'Timeline test', startSource: 'EXPLICIT' })
    const worship = await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      startMs: 1000,
      payload: {
        payloadVersion: 1,
        phase: 'WORSHIP',
        previousPhase: null,
        confidence: 0.9,
        evidenceIds: ['ev-w'],
        analysisRunId: 'ar-1',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    await append(run.id, {
      eventType: 'SERVICE_PHASE_CHANGED',
      dataLevel: 'INTERPRETED',
      source: 'SYSTEM',
      startMs: 5000,
      supersedesEventId: worship.id,
      payload: {
        payloadVersion: 1,
        phase: 'SERMON',
        previousPhase: 'WORSHIP',
        confidence: 0.85,
        evidenceIds: ['ev-s'],
        analysisRunId: 'ar-1',
        recognizerVersion: 'phase-recognizer-v1',
        configVersion: 'phase-recognizer-v1-default',
        transitionReason: 'promote'
      }
    })
    await append(run.id, {
      eventType: 'OPERATOR_ACTION',
      source: 'OPERATOR',
      startMs: 10_000,
      payload: { payloadVersion: 1, action: 'take' }
    })
    await endRun(run.id, new Date('2026-01-01T12:00:10Z'))
    return run
  }

  it('builds and persists a current timeline version from service events', async () => {
    const run = await seedEndedRunWithPhases()
    const { timeline, conflicts } = await buildAndPersistTimeline(run.id)
    expect(conflicts).toHaveLength(0)
    expect(timeline.version).toBe(1)
    expect(timeline.segments.length).toBeGreaterThan(0)
    expect(timeline.segments.some((s) => s.kind === 'PHASE' && s.phase === 'WORSHIP')).toBe(true)

    const current = await getCurrentTimeline(run.id)
    expect(current?.id).toBe(timeline.id)
    expect(current?.segments).toHaveLength(timeline.segments.length)
  })

  it('pages segments and returns compact summary', async () => {
    const run = await seedEndedRunWithPhases()
    const { timeline } = await buildAndPersistTimeline(run.id)

    const version = await getCurrentTimelineVersion(run.id)
    expect(version?.id).toBe(timeline.id)

    const page = await listTimelineSegments(timeline.id, { limit: 1 })
    expect(page).toHaveLength(1)

    const summary = await getTimelineSummary(run.id)
    expect(summary?.segmentCount).toBe(timeline.segments.length)
    expect(summary?.phaseSegmentCount).toBeGreaterThan(0)
    expect(summary?.durationServiceUs).not.toBeNull()
  })

  it('records analysis_runs when recordAnalysisRun is enabled', async () => {
    const run = await seedEndedRunWithPhases()
    const { timeline } = await buildAndPersistTimeline(run.id, { recordAnalysisRun: true })
    expect(timeline.analysisRunId).not.toBeNull()

    const db = getDb()
    const row = db
      .select()
      .from(analysisRuns)
      .where(eq(analysisRuns.id, timeline.analysisRunId!))
      .get()
    expect(row?.status).toBe('COMPLETE')
    expect(row?.featureId).toBe('service-understanding')
    expect(row?.taskId).toBe('timeline-projection')
  })

  it('regenerates with overrides and reports stale anchor conflicts', async () => {
    const run = await seedEndedRunWithPhases()
    const { timeline } = await buildAndPersistTimeline(run.id)
    const worship = timeline.segments.find((s) => s.phase === 'WORSHIP')!

    await appendOverride(run.id, {
      kind: 'relabel',
      targetSegmentIds: [worship.id],
      phase: 'PRAYER'
    })
    await appendOverride(run.id, {
      kind: 'relabel',
      targetSegmentIds: ['stale-segment-id'],
      phase: 'OFFERING'
    })

    const { timeline: next, conflicts } = await regenerateTimeline(run.id)
    expect(next.version).toBe(2)
    expect(next.segments.find((s) => s.phase === 'PRAYER')).toBeDefined()

    expect(conflicts.length).toBeGreaterThanOrEqual(1)
    const stored = await listTimelineConflicts(next.id)
    expect(stored.some((c) => c.kind === 'missing_segment')).toBe(true)

    const third = await regenerateTimeline(run.id)
    expect(third.timeline.segments.find((s) => s.phase === 'PRAYER')).toBeDefined()
    expect(third.conflicts.some((c) => c.kind === 'missing_segment')).toBe(true)

    const db = getDb()
    const versions = db
      .select()
      .from(serviceTimelineVersions)
      .where(eq(serviceTimelineVersions.serviceRunId, run.id))
      .all()
    expect(versions.filter((v) => v.status === 'CURRENT')).toHaveLength(1)
    expect(versions.filter((v) => v.status === 'SUPERSEDED')).toHaveLength(2)
  })

  it('materializes GAP / CLOCK_DISCONTINUITY segments from clock_mapping_segments', async () => {
    const run = await seedEndedRunWithPhases()
    const seg1 = await clockMappingRepository.appendSegment(
      audioSampleAdapter({
        serviceRunId: run.id,
        sourceId: 'mic',
        sampleAnchor: 0,
        sampleRate: 48_000,
        serviceUsAnchor: 1_000_000
      })
    )
    const { closed, opened } = closeAndOpenSegment(seg1, {
      closedAtServiceUs: 3_000_000,
      next: {
        sourceAnchor: 96_000,
        serviceUsAnchor: 5_000_000,
        discontinuityReason: 'SAMPLE_DROP'
      }
    })
    await clockMappingRepository.closeSegment(
      seg1.id,
      closed.observationEndUs!,
      closed.closedAt ?? undefined
    )
    await clockMappingRepository.appendSegment(opened)

    const { timeline } = await buildAndPersistTimeline(run.id)
    const gapSeg = timeline.segments.find((s) => s.kind === 'CLOCK_DISCONTINUITY')
    expect(gapSeg).toBeDefined()
    expect(gapSeg?.startServiceUs).toBe(3_000_000)
    expect(gapSeg?.endServiceUs).toBe(5_000_000)
  })
})
