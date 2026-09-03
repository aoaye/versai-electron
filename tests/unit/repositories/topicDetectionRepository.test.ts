import { eq } from 'drizzle-orm'
import { analysisRuns, topicDetectionVersions } from '../../../src/db/schema'
import { append, endRun, startRun } from '../../../src/db/repositories/serviceEventRepository'
import {
  appendTopicOverride,
  buildAndPersistTopics,
  getCurrentTopicDetection,
  getTopicSummary,
  listTopicConflicts,
  listTopicOccurrences,
  regenerateTopics
} from '../../../src/db/repositories/topicDetectionRepository'
import { buildAndPersistTimeline } from '../../../src/db/repositories/serviceTimelineRepository'
import {
  appendCommittedSegment,
  openOrGetTranscriptSession
} from '../../../src/db/repositories/transcriptRepository'
import { clearServiceClock, setServiceClockPerfNow } from '../../../src/db/serviceClock'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('topicDetectionRepository (VRS-223)', () => {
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

  async function seedRunWithSermonTranscript(): Promise<Awaited<ReturnType<typeof startRun>>> {
    const run = await startRun({
      title: 'Topic test',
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
      text: 'grace grace and gracious mercy fills this teaching on grace today',
      startServiceUs: 10_000_000,
      endServiceUs: 50_000_000,
      hypothesisWindowStartMs: null,
      hypothesisWindowEndMs: null,
      language: 'en',
      confidence: 0.9
    })

    // Advance monotonic clock so endRun stamps SERVICE_ENDED after transcript window.
    perf = 200_000
    await endRun(run.id)
    await buildAndPersistTimeline(run.id)
    return run
  }

  it('persists topic occurrences with evidence', async () => {
    const run = await seedRunWithSermonTranscript()
    const { detection } = await buildAndPersistTopics(run.id, { recordAnalysisRun: true })

    expect(detection.version).toBe(1)
    expect(detection.occurrences.length).toBeGreaterThanOrEqual(1)
    expect(detection.occurrences[0]!.evidence.evidenceSegmentIds.length).toBeGreaterThan(0)

    const current = await getCurrentTopicDetection(run.id)
    expect(current?.id).toBe(detection.id)

    const page = await listTopicOccurrences(detection.id, { limit: 10 })
    expect(page.length).toBe(detection.occurrences.length)

    const summary = await getTopicSummary(run.id)
    expect(summary?.occurrenceCount).toBe(detection.occurrences.length)

    const analysis = getDb()
      .select()
      .from(analysisRuns)
      .where(eq(analysisRuns.serviceRunId, run.id))
      .all()
    expect(analysis.some((row) => row.taskId === 'topic-detection')).toBe(true)
  })

  it('appends override and regenerates with conflicts for stale targets', async () => {
    const run = await seedRunWithSermonTranscript()
    const { detection } = await buildAndPersistTopics(run.id)
    const target = detection.occurrences[0]
    expect(target).toBeDefined()

    await appendTopicOverride(run.id, {
      kind: 'relabel',
      targetOccurrenceIds: [target!.id],
      relabelTaxonomyId: 'sermon:faith'
    })

    const regenerated = await regenerateTopics(run.id)
    expect(regenerated.detection.version).toBe(2)

    const versions = getDb()
      .select()
      .from(topicDetectionVersions)
      .where(eq(topicDetectionVersions.serviceRunId, run.id))
      .all()
    expect(versions.some((v) => v.status === 'SUPERSEDED')).toBe(true)
    expect(versions.some((v) => v.status === 'CURRENT' && v.version === 2)).toBe(true)

    await appendTopicOverride(run.id, {
      kind: 'dismiss',
      targetOccurrenceIds: ['does-not-exist']
    })
    const withConflict = await regenerateTopics(run.id)
    const conflicts = await listTopicConflicts(withConflict.detection.id)
    expect(conflicts.some((c) => c.kind === 'missing_occurrence')).toBe(true)
  })
})
