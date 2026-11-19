import {
  buildLyricDiagnosticsExport,
  LyricDiagnosticRingBuffer,
  type LyricDiagnosticsSnapshot
} from '../../../src/shared/lyricTracking/diagnostics'
import { createLyricTrackingCoordinator } from '../../../src/shared/lyricTracking/coordinator'
import { evaluateThresholds } from '../../../scripts/lyric-following-benchmark/src/thresholds'
import { buildSyntheticCorpus } from '../../../tests/harnesses/lyricTracking/replay/fixtures/syntheticCorpus'
import {
  LYRIC_FOLLOWING_METRICS_VERSION,
  LYRIC_FOLLOWING_REPORT_VERSION,
  LYRIC_FOLLOWING_SCENARIO_CLASSES,
  LYRIC_FOLLOWING_SEMANTICS_ID,
  LYRIC_FOLLOWING_THRESHOLD_VERSION,
  aggregateMetrics,
  buildWorstCases,
  parseLyricFollowingReport,
  runLyricFollowingHarness,
  scoreCase
} from '../../../tests/harnesses/lyricTracking/replay'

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

const zeroMinimums = {
  minCaseCount: 0,
  minLabelledDurationMs: 0,
  minTrackingDurationMs: 0,
  minAbstentionDurationMs: 0,
  minCalibrationWeightMs: 0,
  minTransitionAttempts: 0,
  minRecoveryAttempts: 0,
  minProcessingLatencySamples: 0
}

function makeThresholds(): unknown {
  return {
    version: LYRIC_FOLLOWING_THRESHOLD_VERSION,
    reportVersion: LYRIC_FOLLOWING_REPORT_VERSION,
    metricsVersion: LYRIC_FOLLOWING_METRICS_VERSION,
    semanticsId: LYRIC_FOLLOWING_SEMANTICS_ID,
    trackerId: 'adaptive-tracker-v1',
    evidenceDesignation: 'synthetic-regression',
    expectedCaseIdentities: buildSyntheticCorpus()
      .cases.map((fixtureCase) => ({
        caseId: fixtureCase.id,
        scenarioClass: fixtureCase.scenarioClass
      }))
      .sort((a, b) => a.caseId.localeCompare(b.caseId)),
    minimums: zeroMinimums,
    perScenarioMinimums: Object.fromEntries(
      LYRIC_FOLLOWING_SCENARIO_CLASSES.map((scenarioClass) => [scenarioClass, zeroMinimums])
    ),
    gates: {
      minLineAccuracy: 0,
      minTrackingCoverage: 0,
      minAbstentionPrecision: 0,
      minAbstentionRecall: 0,
      minTransitionSuccessRate: 0,
      minRecoverySuccessRate: 0,
      minCalibrationCoverage: 0,
      maxBrierScore: 1,
      maxExpectedCalibrationError: 1,
      maxFalseAdvanceCount: 1,
      maxFalseMatchCount: 100,
      maxProcessingLatencyP95Ms: 100
    }
  }
}

function makeThresholdReport(): ReturnType<typeof runLyricFollowingHarness>['report'] {
  return runLyricFollowingHarness({
    trackerId: 'adaptive-tracker-v1',
    processingLatencyMode: 'runtime'
  }).report
}

describe('lyric following thresholds (VRS-313)', () => {
  it('passes a compatible runtime-observation report', () => {
    const report = runLyricFollowingHarness({
      trackerId: 'adaptive-tracker-v1',
      processingLatencyMode: 'runtime'
    }).report
    expect(evaluateThresholds(report, makeThresholds())).toEqual({ ok: true, failures: [] })
  })

  it('skips latency sample and p95 gates for disabled-measurement reports', () => {
    const report = runLyricFollowingHarness({
      trackerId: 'adaptive-tracker-v1',
      processingLatencyMode: 'disabled'
    }).report
    const thresholds = makeThresholds() as {
      minimums: { minProcessingLatencySamples: number }
      perScenarioMinimums: Record<string, { minProcessingLatencySamples: number }>
    }
    thresholds.minimums.minProcessingLatencySamples = 19
    for (const scenario of Object.values(thresholds.perScenarioMinimums)) {
      scenario.minProcessingLatencySamples = 2
    }
    expect(report.aggregate.observations.processingLatency.mode).toBe('disabled')
    expect(report.aggregate.observations.processingLatency.p95Ms).toBeNull()
    expect(evaluateThresholds(report, thresholds)).toEqual({ ok: true, failures: [] })
  })

  it('fails clearly when false advances regress', () => {
    const report = makeThresholdReport()
    report.aggregate.falseAdvanceCount = 2
    const gate = evaluateThresholds(report, makeThresholds())
    expect(gate.ok).toBe(false)
    expect(gate.failures[0]).toMatch(/^Invalid report:/)
  })

  it('strictly parses the complete report before threshold comparisons', () => {
    const report = makeThresholdReport()
    const missingMetric = structuredClone(report) as Record<string, unknown>
    delete (missingMetric.aggregate as Record<string, unknown>).lineAccuracy
    const missing = evaluateThresholds(missingMetric, makeThresholds())
    expect(missing.ok).toBe(false)
    expect(missing.failures[0]).toMatch(/^Invalid report:/)

    const unknownNested = structuredClone(report)
    ;(unknownNested.aggregate.weights as unknown as Record<string, unknown>).unexpected = true
    const unknown = evaluateThresholds(unknownNested, makeThresholds())
    expect(unknown.ok).toBe(false)
    expect(unknown.failures[0]).toMatch(/^Invalid report:/)
  })

  it.each([
    'lineAccuracy',
    'trackingCoverage',
    'abstentionPrecision',
    'abstentionRecall',
    'transitionSuccessRate',
    'recoverySuccessRate',
    'calibrationCoverage',
    'brierScore',
    'expectedCalibrationError'
  ] as const)('fails a null required metric mutation: %s', (metric) => {
    const report = makeThresholdReport()
    report.aggregate[metric] = null
    const gate = evaluateThresholds(report, makeThresholds())
    expect(gate.ok).toBe(false)
    expect(gate.failures.join('\n')).toMatch(/Invalid report|metric is null/i)
    expect(gate.failures.join('\n')).not.toMatch(/maxFalseAdvanceCount/)
  })

  it('fails a null processing-latency p95 mutation', () => {
    const report = makeThresholdReport()
    report.aggregate.observations.processingLatency.p95Ms = null
    const gate = evaluateThresholds(report, makeThresholds())
    expect(gate.ok).toBe(false)
    expect(gate.failures.join('\n')).toMatch(/Invalid report|processingLatency/i)
  })

  it('fails strict report, threshold version, semantics, and tracker mismatches', () => {
    const report = makeThresholdReport()
    const badReport = { ...report, version: 1 }
    expect(evaluateThresholds(badReport, makeThresholds()).failures[0]).toMatch(/^Invalid report:/)

    for (const [mutation, expected] of [
      [{ semanticsId: 'wrong-semantics' }, /Invalid thresholds/],
      [{ trackerId: 'other-tracker' }, /trackerId mismatch/],
      [{ reportVersion: 1 }, /Invalid thresholds/]
    ] as const) {
      const thresholds = { ...(makeThresholds() as Record<string, unknown>), ...mutation }
      const gate = evaluateThresholds(report, thresholds)
      expect(gate.ok).toBe(false)
      expect(gate.failures[0]).toMatch(expected)
    }
  })

  it('fails evidence, aggregate minimum, and missing per-scenario data', () => {
    const report = runLyricFollowingHarness({
      trackerId: 'adaptive-tracker-v1',
      processingLatencyMode: 'runtime'
    }).report
    const evidence = evaluateThresholds(report, {
      ...(makeThresholds() as Record<string, unknown>),
      evidenceDesignation: 'field-evaluation'
    })
    expect(evidence.failures).toContain('evidenceDesignation mismatch')

    const minimums = {
      ...(makeThresholds() as { minimums: typeof zeroMinimums }).minimums,
      minCaseCount: report.aggregate.caseCount + 1
    }
    const insufficient = evaluateThresholds(report, {
      ...(makeThresholds() as Record<string, unknown>),
      minimums
    })
    expect(insufficient.failures.join('\n')).toMatch(/aggregate\.minCaseCount/)

    const missingScenario = structuredClone(report)
    delete missingScenario.perScenarioClass.clean_vocals
    const missing = evaluateThresholds(missingScenario, makeThresholds())
    expect(missing.failures[0]).toMatch(/^Invalid report:/)
  })

  it('rejects report ratios and ECE bin mutations before comparison', () => {
    const report = runLyricFollowingHarness({ trackerId: 'adaptive-tracker-v1' }).report
    const badRatio = structuredClone(report)
    badRatio.aggregate.lineAccuracy = 1.01
    expect(evaluateThresholds(badRatio, makeThresholds()).failures[0]).toMatch(/^Invalid report:/)

    const badBin = structuredClone(report)
    badBin.aggregate.calibrationBins[0]!.upper = 0.11
    expect(evaluateThresholds(badBin, makeThresholds()).failures[0]).toMatch(/^Invalid report:/)

    const badWeight = structuredClone(report)
    badWeight.aggregate.calibrationBins[0]!.weightMs += 1
    expect(evaluateThresholds(badWeight, makeThresholds()).failures[0]).toMatch(/^Invalid report:/)
  })

  it('rejects adversarial semantic mutations at the threshold trust boundary', () => {
    const source = makeThresholdReport()
    const mutations: ((report: typeof source) => void)[] = [
      (report) => {
        report.metrics[0]!.lineAccuracy = report.metrics[0]!.lineAccuracy === 0 ? 1 : 0
      },
      (report) => {
        report.metrics[0]!.brierScore = report.metrics[0]!.brierScore === 0 ? 1 : 0
      },
      (report) => {
        const bin = report.metrics[0]!.calibrationBins.find((candidate) => candidate.weightMs > 0)!
        bin.accuracy = bin.accuracy === 0 ? 1 : 0
      },
      (report) => {
        report.metrics[0]!.weights.transitionAttempts += 1
      },
      (report) => {
        report.aggregate.lineAccuracy = report.aggregate.lineAccuracy === 0 ? 1 : 0
      },
      (report) => {
        report.metrics[1]!.caseId = report.metrics[0]!.caseId
      },
      (report) => {
        ;[report.metrics[0], report.metrics[1]] = [report.metrics[1]!, report.metrics[0]!]
      },
      (report) => {
        report.metrics[0]!.scenarioClass = report.metrics[1]!.scenarioClass
      },
      (report) => {
        const scenarioClass = report.metrics[0]!.scenarioClass
        report.perScenarioClass[scenarioClass]!.lineAccuracy =
          report.perScenarioClass[scenarioClass]!.lineAccuracy === 0 ? 1 : 0
      },
      (report) => {
        report.worstCases.lineAccuracy = 'not-a-case'
      }
    ]
    for (const mutate of mutations) {
      const report = structuredClone(source)
      mutate(report)
      const result = evaluateThresholds(report, makeThresholds())
      expect(result.ok).toBe(false)
      expect(result.failures[0]).toMatch(/^Invalid report:/)
    }
  })

  it('rejects coordinated evidence-label forgery via fixture-bound threshold identities', () => {
    const source = makeThresholdReport()
    const forged = structuredClone(source)
    const original = forged.metrics[0]!
    const relabeled = scoreCase(
      '000-forged-case',
      original.scenarioClass === 'clean_vocals' ? 'asr_noise' : 'clean_vocals',
      original.scoringEvidence.predictions,
      original.scoringEvidence.groundTruth,
      { processingLatencyMode: original.observations.processingLatency.mode }
    )
    forged.metrics[0] = relabeled
    forged.metrics.sort((a, b) => a.caseId.localeCompare(b.caseId))
    forged.aggregate = aggregateMetrics(forged.metrics)
    forged.perScenarioClass = {}
    for (const metric of forged.metrics) {
      const members = forged.metrics.filter(
        (candidate) => candidate.scenarioClass === metric.scenarioClass
      )
      forged.perScenarioClass[metric.scenarioClass] = aggregateMetrics(members)
    }
    forged.worstCases = buildWorstCases(forged.metrics)

    expect(() => parseLyricFollowingReport(forged)).not.toThrow()
    const gate = evaluateThresholds(forged, makeThresholds())
    expect(gate.ok).toBe(false)
    expect(gate.failures.some((failure) => /expectedCaseIdentities mismatch/.test(failure))).toBe(
      true
    )
  })
})
