import {
  buildLyricDiagnosticsExport,
  LyricDiagnosticRingBuffer,
  type LyricDiagnosticsSnapshot
} from '../../../src/shared/lyricTracking/diagnostics'
import { createLyricTrackingCoordinator } from '../../../src/shared/lyricTracking/coordinator'
import { evaluateThresholds } from '../../../scripts/lyric-following-benchmark/src/thresholds'
import type { LyricFollowingReport } from '../../../src/shared/lyricTracking/replay/types'

describe('lyric diagnostics (VRS-169)', () => {
  it('redacts transcript text by default and includes raw when consented', () => {
    const snapshot: LyricDiagnosticsSnapshot = {
      schemaVersion: 1,
      policyVersion: 1,
      health: 'ACTIVE',
      queue: {
        factual: 0,
        committed: 0,
        provisionalPending: false,
        dropped: 0,
        provisionalOverwrites: 0
      },
      latencyP50Ms: 1,
      latencyP95Ms: 2,
      redacted: true,
      traces: [
        {
          traceId: 'lt-1',
          parentTraceId: null,
          tMs: 1,
          serviceRunId: 'run',
          itemId: 'item',
          songId: 'song',
          sourceRevision: 'rev',
          transcriptCommittedPreview: 'Amazing grace how sweet',
          transcriptProvisionalPreview: 'the sound',
          transcriptHasRevision: true,
          evidence: null,
          mode: 'TRACKING',
          transitionReason: 'enter_tracking',
          confidence: 0.9,
          slideId: 's1',
          lineId: 'l1',
          occurrenceId: 'o1',
          suggestedSlideId: 's1',
          displayedSlideId: null,
          operatorAction: null,
          queue: {
            factual: 0,
            committed: 0,
            provisionalPending: false,
            dropped: 0,
            provisionalOverwrites: 0
          },
          latency: { matchMs: 1, trackerMs: 1, totalMs: 2 }
        }
      ]
    }

    const redacted = buildLyricDiagnosticsExport(snapshot)
    expect(redacted.redacted).toBe(true)
    expect(redacted.traces[0]?.transcriptCommittedPreview).toMatch(/^\[redacted:/)
    expect(redacted.traces[0]?.transcriptCommittedPreview).not.toContain('Amazing')

    const raw = buildLyricDiagnosticsExport(snapshot, { includeRawText: true })
    expect(raw.redacted).toBe(false)
    expect(raw.traces[0]?.transcriptCommittedPreview).toContain('Amazing')
  })

  it('records bounded traces and queue stats from the coordinator', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: `[verse]\nAmazing grace how sweet the sound\nThat saved a wretch like me`,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestTranscript({
      display: { committedText: 'amazing grace how sweet the sound', provisionalTail: '' },
      retrieval: { committedText: 'amazing grace how sweet the sound' },
      revision: { previousCommitted: '', committedText: 'amazing grace how sweet the sound' },
      policyId: 'local-agreement-2'
    })
    const diagnostics = coordinator.getDiagnostics()
    expect(diagnostics.traces.length).toBeGreaterThan(0)
    expect(diagnostics.queue).toEqual(
      expect.objectContaining({
        factual: expect.any(Number),
        dropped: expect.any(Number),
        provisionalOverwrites: expect.any(Number)
      })
    )
    expect(diagnostics.redacted).toBe(true)
    expect(diagnostics.traces[0]?.transcriptCommittedPreview).toMatch(/^\[redacted:/)
  })

  it('records cue operator actions without mutating tracker position', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: `[verse]\nAmazing grace how sweet the sound\nThat saved a wretch like me`,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    const before = coordinator.getSnapshot().tracker?.slideId ?? null
    coordinator.recordOperatorCue({ slideId: 'cue-slide' })
    expect(coordinator.getSnapshot().tracker?.slideId ?? null).toBe(before)
    const cueTrace = coordinator.getDiagnostics().traces.find((t) => t.operatorAction === 'cue')
    expect(cueTrace?.slideId).toBe('cue-slide')
    expect(cueTrace?.displayedSlideId).toBe('cue-slide')
  })

  it('correlates evidence → cue → display on a parentTraceId chain', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: `[verse]\nAmazing grace how sweet the sound\nThat saved a wretch like me`,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestTranscript({
      display: { committedText: 'amazing grace how sweet the sound', provisionalTail: '' },
      retrieval: { committedText: 'amazing grace how sweet the sound' },
      revision: { previousCommitted: '', committedText: 'amazing grace how sweet the sound' },
      policyId: 'local-agreement-2'
    })
    const evidence = coordinator.getDiagnostics().traces.find((t) => t.evidence != null)
    expect(evidence?.traceId).toBeTruthy()
    coordinator.recordOperatorCue({ slideId: evidence?.suggestedSlideId ?? 's1' })
    const cue = coordinator.getDiagnostics().traces.find((t) => t.operatorAction === 'cue')
    expect(cue?.parentTraceId).toBe(evidence?.traceId)
    expect(cue?.displayedSlideId).toBeTruthy()
  })

  it('clears latency samples on unbind', () => {
    const coordinator = createLyricTrackingCoordinator({ nowMs: () => 1000 })
    coordinator.bindLiveSong({
      serviceRunId: 'run-1',
      itemId: 'song-abc-1',
      songId: 'abc',
      lyrics: `[verse]\nAmazing grace how sweet the sound\nThat saved a wretch like me`,
      songUpdatedAt: '2026-01-01T00:00:00.000Z'
    })
    coordinator.ingestTranscript({
      display: { committedText: 'amazing grace how sweet the sound', provisionalTail: '' },
      retrieval: { committedText: 'amazing grace how sweet the sound' },
      revision: { previousCommitted: '', committedText: 'amazing grace how sweet the sound' },
      policyId: 'local-agreement-2'
    })
    expect(coordinator.getDiagnostics().latencyP50Ms).not.toBeNull()
    coordinator.unbindLiveSong()
    const after = coordinator.getDiagnostics()
    expect(after.traces).toHaveLength(0)
    expect(after.latencyP50Ms).toBeNull()
    expect(after.latencyP95Ms).toBeNull()
  })

  it('keeps ring buffer bounded', () => {
    const ring = new LyricDiagnosticRingBuffer(3)
    for (let i = 0; i < 10; i++) {
      ring.push({
        traceId: `t-${i}`,
        parentTraceId: null,
        tMs: i,
        serviceRunId: null,
        itemId: null,
        songId: null,
        sourceRevision: null,
        transcriptCommittedPreview: null,
        transcriptProvisionalPreview: null,
        transcriptHasRevision: false,
        evidence: null,
        mode: null,
        transitionReason: null,
        confidence: null,
        slideId: null,
        lineId: null,
        occurrenceId: null,
        suggestedSlideId: null,
        displayedSlideId: null,
        operatorAction: null,
        queue: {
          factual: 0,
          committed: 0,
          provisionalPending: false,
          dropped: 0,
          provisionalOverwrites: 0
        },
        latency: { matchMs: null, trackerMs: null, totalMs: null }
      })
    }
    expect(ring.size()).toBe(3)
    expect(ring.list().map((t) => t.traceId)).toEqual(['t-7', 't-8', 't-9'])
  })
})

describe('lyric following thresholds (VRS-169)', () => {
  it('fails clearly when false advances regress', () => {
    const report = {
      version: 1,
      configuration: {
        trackerId: 'adaptive-tracker-v1',
        fixturePath: 'x',
        platform: 'test'
      },
      provenance: { kind: 'synthetic' },
      metrics: [],
      aggregate: {
        sectionAccuracy: 1,
        slideAccuracy: 1,
        lineAccuracy: 1,
        trackingCoverage: 1,
        abstentionRate: 0.8,
        falseAdvanceCount: 2,
        falseMatchCount: 0,
        meanTransitionLatencyMs: 0,
        meanReacquisitionMs: 0,
        meanProcessingLatencyMs: 0,
        confidenceCalibration: 0.9,
        matchLatencyP50Ms: 1,
        matchLatencyP95Ms: 2
      }
    } as unknown as LyricFollowingReport

    const gate = evaluateThresholds(report, {
      version: 1,
      trackerId: 'adaptive-tracker-v1',
      aggregate: {
        maxFalseAdvanceCount: 0,
        minAbstentionRate: 0.5,
        minLineAccuracy: 0.25,
        minSlideAccuracy: 0.7,
        minConfidenceCalibration: 0.4,
        maxMatchLatencyP95Ms: 25,
        maxMeanReacquisitionMs: 5000
      }
    })
    expect(gate.ok).toBe(false)
    expect(gate.failures[0]).toMatch(/falseAdvanceCount/)
  })
})
