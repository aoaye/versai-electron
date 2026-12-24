import { createLyricTrackingCoordinator } from '../../../src/shared/lyricTracking/coordinator'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { resolveOutputDirectory } from '../../../scripts/lyric-following-benchmark/src/outputPaths'
import { createLexicalEvidenceMatcher } from '../../../src/shared/lyricTracking/evidence/lexicalEvidenceMatcher'
import {
  aggregateMetrics,
  AdaptiveLyricTrackerAdapter,
  buildWorstCases,
  buildSyntheticCorpus,
  createLexicalBaselineTracker,
  deterministicReportProjection,
  deriveMetricValues,
  FixtureValidationError,
  EvidenceMatcherTrackerAdapter,
  groupMetricsByScenario,
  LYRIC_FOLLOWING_SCENARIO_CLASSES,
  parseFixtureBundle,
  parseLyricFollowingReport,
  replayFixtureCase,
  resolveTrackerFactory,
  runLyricFollowingHarness,
  scoreCase,
  snapshotFromCommitted,
  stableStringify,
  type CustomLyricFollowingTrackerDescriptor,
  type GroundTruthInterval,
  type LyricFollowingFixtureBundle,
  type LyricFollowingTracker,
  type TrackerPrediction
} from '../../../tests/harnesses/lyricTracking/replay'

const root = join(__dirname, '../../..')

function prediction(
  tMs: number,
  state: TrackerPrediction['state'],
  lineId: string | null,
  confidence = 0.8
): TrackerPrediction {
  return {
    tMs,
    state,
    occurrenceId: lineId,
    slideId: lineId,
    lineId,
    confidence,
    processingLatencyMs: tMs / 100
  }
}

describe('lyric-following replay v2', () => {
  it('requires a fresh tracker identity and accepted reset per case', () => {
    const corpus = buildSyntheticCorpus()
    const shared = createLexicalBaselineTracker()
    expect(() =>
      runLyricFollowingHarness({
        fixture: corpus,
        trackerDescriptor: { id: 'custom:shared-test', create: () => shared }
      })
    ).toThrow(/reused an identity/)
    const replay = replayFixtureCase(corpus.cases[0]!, createLexicalBaselineTracker())
    expect(replay.resetReceipt).toEqual(
      expect.objectContaining({
        accepted: true,
        tMs: 0,
        sourceRevision: replay.document.sourceRevision
      })
    )
    expect(() =>
      runLyricFollowingHarness({
        fixture: { ...corpus, cases: [corpus.cases[0]!] },
        trackerDescriptor: {
          id: 'custom:rejected-reset-test',
          create: () => ({
            reset: (document) => ({
              accepted: false,
              tMs: 0,
              sourceRevision: document.sourceRevision,
              reason: 'rejected'
            }),
            ingestTranscript: () => prediction(0, 'UNCERTAIN', null),
            ingestOperator: () => null
          })
        }
      })
    ).toThrow(/rejected clean reset/)
    expect(() =>
      runLyricFollowingHarness({
        fixture: { ...corpus, cases: [corpus.cases[0]!] },
        trackerDescriptor: {
          id: 'custom:wrong-revision-test',
          create: () => ({
            reset: () => ({
              accepted: true,
              tMs: 0,
              sourceRevision: 'wrong-revision'
            }),
            ingestTranscript: () => prediction(0, 'UNCERTAIN', null),
            ingestOperator: () => null
          })
        }
      })
    ).toThrow(/rejected clean reset/)
  })

  it.each(['lexical-baseline-v1', 'evidence-matcher-v1', 'adaptive-tracker-v1'] as const)(
    '%s is invariant to case order',
    (trackerId) => {
      const corpus = buildSyntheticCorpus()
      const forward = runLyricFollowingHarness({ fixture: corpus, trackerId })
      const reversed = runLyricFollowingHarness({
        fixture: { ...corpus, cases: [...corpus.cases].reverse() },
        trackerId
      })
      expect(deterministicReportProjection(forward.report)).toEqual(
        deterministicReportProjection(reversed.report)
      )
    }
  )

  it('uses piecewise half-open durations and last equal-time prediction', () => {
    const truth: GroundTruthInterval[] = [
      {
        startMs: 0,
        endMs: 1000,
        state: 'TRACKING',
        acceptable: [{ lineId: 'right', slideId: 'right', occurrenceId: 'right' }]
      }
    ]
    const metrics = scoreCase(
      'duration',
      'clean_vocals',
      [
        prediction(200, 'TRACKING', 'wrong', 0.9),
        prediction(500, 'TRACKING', 'wrong', 0.9),
        prediction(500, 'TRACKING', 'right', 0.9)
      ],
      truth
    )
    expect(metrics.weights.trackingUncoveredDurationMs).toBe(200)
    expect(metrics.trackingCoverage).toBe(0.8)
    expect(metrics.lineAccuracy).toBe(0.5)
    expect(metrics.calibrationCoverage).toBe(0.8)
  })

  it('scores abstention TP/FP/FN and actual-correctness calibration', () => {
    const truth: GroundTruthInterval[] = [
      { startMs: 0, endMs: 100, state: 'UNCERTAIN', acceptable: [] },
      {
        startMs: 100,
        endMs: 200,
        state: 'TRACKING',
        acceptable: [{ lineId: 'right' }]
      }
    ]
    const metrics = scoreCase(
      'abstention',
      'wrong_song',
      [prediction(0, 'REACQUIRING', null, 0.8), prediction(100, 'UNCERTAIN', null, 0.8)],
      truth
    )
    expect(metrics.weights.abstentionTpMs).toBe(100)
    expect(metrics.weights.abstentionFpMs).toBe(100)
    expect(metrics.weights.abstentionFnMs).toBe(0)
    expect(metrics.abstentionPrecision).toBe(0.5)
    expect(metrics.abstentionRecall).toBe(1)
    expect(metrics.brierScore).toBeCloseTo(0.34)
    expect(metrics.calibrationBins).toHaveLength(10)
  })

  it('records transition and recovery success or right-censoring', () => {
    const truth: GroundTruthInterval[] = [
      { startMs: 0, endMs: 100, state: 'TRACKING', acceptable: [{ lineId: 'a' }] },
      { startMs: 100, endMs: 200, state: 'TRACKING', acceptable: [{ lineId: 'b' }] },
      { startMs: 200, endMs: 300, state: 'REACQUIRING', acceptable: [{ lineId: 'c' }] },
      { startMs: 300, endMs: 400, state: 'REACQUIRING', acceptable: [{ lineId: 'd' }] }
    ]
    const metrics = scoreCase(
      'attempts',
      'reacquisition',
      [
        prediction(0, 'TRACKING', 'a'),
        prediction(200, 'TRACKING', 'b'),
        prediction(300, 'TRACKING', 'c')
      ],
      truth
    )
    expect(metrics.transitionRecords[0]).toEqual(
      expect.objectContaining({ outcome: 'success', latencyMs: 100 })
    )
    expect(metrics.recoveryRecords.map((record) => record.outcome)).toEqual([
      'success',
      'right_censored'
    ])
    expect(metrics.recoveryRecords[1]!.latencyMs).toBeNull()
  })

  it('credits carry-forward TRACKING state at attempt start with zero latency', () => {
    const metrics = scoreCase(
      'carry-forward',
      'reacquisition',
      [prediction(50, 'TRACKING', 'b')],
      [
        { startMs: 0, endMs: 100, state: 'TRACKING', acceptable: [{ lineId: 'a' }] },
        { startMs: 100, endMs: 200, state: 'TRACKING', acceptable: [{ lineId: 'b' }] },
        { startMs: 200, endMs: 300, state: 'REACQUIRING', acceptable: [{ lineId: 'b' }] }
      ]
    )
    expect(metrics.transitionRecords[0]).toEqual(
      expect.objectContaining({ outcome: 'success', latencyMs: 0 })
    )
    expect(metrics.recoveryRecords[0]).toEqual(
      expect.objectContaining({ outcome: 'success', latencyMs: 0 })
    )
  })

  it('does not count non-TRACKING predictions as transition or recovery success', () => {
    const metrics = scoreCase(
      'non-tracking-attempt',
      'reacquisition',
      [prediction(100, 'REACQUIRING', 'b'), prediction(250, 'UNCERTAIN', 'c')],
      [
        { startMs: 0, endMs: 100, state: 'TRACKING', acceptable: [{ lineId: 'a' }] },
        { startMs: 100, endMs: 200, state: 'TRACKING', acceptable: [{ lineId: 'b' }] },
        { startMs: 200, endMs: 300, state: 'REACQUIRING', acceptable: [{ lineId: 'c' }] }
      ]
    )
    expect(metrics.transitionRecords[0]!.outcome).toBe('right_censored')
    expect(metrics.recoveryRecords[0]!.outcome).toBe('right_censored')
  })

  it('validates closed classes, positive ordered labels, and recovery targets', () => {
    const corpus = buildSyntheticCorpus()
    expect(new Set(corpus.cases.map((fixtureCase) => fixtureCase.scenarioClass))).toEqual(
      new Set(LYRIC_FOLLOWING_SCENARIO_CLASSES)
    )
    const broken = {
      ...corpus,
      cases: [
        {
          ...corpus.cases[0]!,
          groundTruth: [{ startMs: 1, endMs: 1, state: 'REACQUIRING', acceptable: [] }]
        }
      ]
    }
    expect(() => parseFixtureBundle(broken)).toThrow(FixtureValidationError)
  })

  it('rejects TRACKING and REACQUIRING targets without non-empty line IDs', () => {
    const corpus = buildSyntheticCorpus()
    for (const state of ['TRACKING', 'REACQUIRING'] as const) {
      for (const acceptable of [[{ slideId: 'slide-only' }], [{ lineId: '   ' }]]) {
        expect(() =>
          parseFixtureBundle({
            ...corpus,
            cases: [
              {
                ...corpus.cases[0]!,
                groundTruth: [{ startMs: 0, endMs: 1, state, acceptable }]
              }
            ]
          })
        ).toThrow(/non-empty lineId/)
      }
    }
  })

  it('rejects unknown fixture fields at every nested object level', () => {
    const corpus = buildSyntheticCorpus()
    const baseCase = corpus.cases[0]!
    const transcript = baseCase.transcriptEvents[0]!
    const operatorCase = corpus.cases.find((item) => item.operatorEvents?.length)!
    const operator = operatorCase.operatorEvents![0]!
    const interval = baseCase.groundTruth[0]!
    const position = interval.acceptable[0]!
    const mutations: unknown[] = [
      { ...corpus, unknown: true },
      { ...corpus, provenance: { ...corpus.provenance, unknown: true } },
      { ...corpus, cases: [{ ...baseCase, unknown: true }] },
      { ...corpus, cases: [{ ...baseCase, song: { ...baseCase.song, unknown: true } }] },
      {
        ...corpus,
        cases: [
          {
            ...baseCase,
            transcriptEvents: [{ ...transcript, unknown: true }]
          }
        ]
      },
      {
        ...corpus,
        cases: [
          {
            ...baseCase,
            transcriptEvents: [
              { ...transcript, snapshot: { ...transcript.snapshot, unknown: true } }
            ]
          }
        ]
      },
      {
        ...corpus,
        cases: [
          {
            ...baseCase,
            transcriptEvents: [
              {
                ...transcript,
                snapshot: {
                  ...transcript.snapshot,
                  display: { ...transcript.snapshot.display, unknown: true }
                }
              }
            ]
          }
        ]
      },
      {
        ...corpus,
        cases: [
          {
            ...baseCase,
            transcriptEvents: [
              {
                ...transcript,
                snapshot: {
                  ...transcript.snapshot,
                  retrieval: { ...transcript.snapshot.retrieval, unknown: true }
                }
              }
            ]
          }
        ]
      },
      {
        ...corpus,
        cases: [
          {
            ...baseCase,
            transcriptEvents: [
              {
                ...transcript,
                snapshot: {
                  ...transcript.snapshot,
                  revision: { previousCommitted: '', committedText: '', unknown: true }
                }
              }
            ]
          }
        ]
      },
      {
        ...corpus,
        cases: [
          {
            ...operatorCase,
            operatorEvents: [{ ...operator, unknown: true }]
          }
        ]
      },
      {
        ...corpus,
        cases: [{ ...baseCase, groundTruth: [{ ...interval, unknown: true }] }]
      },
      {
        ...corpus,
        cases: [
          {
            ...baseCase,
            groundTruth: [{ ...interval, acceptable: [{ ...position, unknown: true }] }]
          }
        ]
      }
    ]
    for (const mutation of mutations) {
      expect(() => parseFixtureBundle(mutation)).toThrow(FixtureValidationError)
    }
    expect(() =>
      runLyricFollowingHarness({
        fixture: { ...corpus, unknown: true } as unknown as LyricFollowingFixtureBundle
      })
    ).toThrow(FixtureValidationError)
  })

  it('preserves within-kind event order after operator-before-transcript precedence', () => {
    const base = buildSyntheticCorpus().cases[0]!
    const fixtureCase = {
      ...base,
      transcriptEvents: [
        { tMs: 0, snapshot: snapshotFromCommitted('tx-1') },
        { tMs: 0, snapshot: snapshotFromCommitted('tx-2') }
      ],
      operatorEvents: [
        { tMs: 0, type: 'anchor' as const, lineId: 'op-1' },
        { tMs: 0, type: 'anchor' as const, lineId: 'op-2' }
      ]
    }
    const tracker: LyricFollowingTracker = {
      reset: (document) => ({ accepted: true, tMs: 0, sourceRevision: document.sourceRevision }),
      ingestOperator: (event) => prediction(event.tMs, 'TRACKING', event.lineId ?? null),
      ingestTranscript: (event) =>
        prediction(event.tMs, 'TRACKING', event.snapshot.retrieval.committedText)
    }
    expect(replayFixtureCase(fixtureCase, tracker).predictions.map((item) => item.lineId)).toEqual([
      'op-1',
      'op-2',
      'tx-1',
      'tx-2'
    ])
  })

  it('uses fixed ECE bin boundaries and duration weights', () => {
    const metrics = scoreCase(
      'ece',
      'clean_vocals',
      [
        prediction(0, 'TRACKING', 'right', 0.1),
        prediction(100, 'TRACKING', 'right', 0.2),
        prediction(200, 'TRACKING', 'right', 0.9),
        prediction(300, 'TRACKING', 'right', 1)
      ],
      [{ startMs: 0, endMs: 400, state: 'TRACKING', acceptable: [{ lineId: 'right' }] }]
    )
    expect(metrics.calibrationBins[0]!.weightMs).toBe(0)
    expect(metrics.calibrationBins[1]!.weightMs).toBe(100)
    expect(metrics.calibrationBins[2]!.weightMs).toBe(100)
    expect(metrics.calibrationBins[9]!.weightMs).toBe(200)
    expect(metrics.expectedCalibrationError).toBeCloseTo(0.45)
  })

  it('returns null for every zero-denominator metric', () => {
    const metrics = scoreCase(
      'nulls',
      'reacquisition',
      [],
      [{ startMs: 0, endMs: 100, state: 'REACQUIRING', acceptable: [{ lineId: 'x' }] }]
    )
    expect(metrics.lineAccuracy).toBeNull()
    expect(metrics.trackingCoverage).toBeNull()
    expect(metrics.abstentionPrecision).toBeNull()
    expect(metrics.abstentionRecall).toBeNull()
    expect(metrics.calibrationCoverage).toBeNull()
    expect(metrics.recoveryLatencyMeanMs).toBeNull()
    expect(metrics.observations.processingLatency.p95Ms).toBeNull()
  })

  it('aggregates required raw latency samples for per-scenario percentiles', () => {
    const truth: GroundTruthInterval[] = [
      { startMs: 0, endMs: 300, state: 'TRACKING', acceptable: [{ lineId: 'right' }] }
    ]
    const first = scoreCase(
      'a',
      'clean_vocals',
      [prediction(0, 'TRACKING', 'right'), prediction(100, 'TRACKING', 'right')],
      truth
    )
    const second = scoreCase(
      'b',
      'clean_vocals',
      [{ ...prediction(0, 'TRACKING', 'right'), processingLatencyMs: 2 }],
      truth
    )
    const aggregate = aggregateMetrics([second, first])
    expect(aggregate.observations.processingLatency.samplesMs).toEqual([0, 1, 2])
    expect(aggregate.observations.processingLatency.p50Ms).toBe(1)
    expect(aggregate.observations.processingLatency.p95Ms).toBe(2)
  })

  it('times complete transcript matching and excludes operator predictions', () => {
    const corpus = buildSyntheticCorpus()
    const adaptiveMatcher = createLexicalEvidenceMatcher()
    const adaptiveMatch = jest.spyOn(adaptiveMatcher, 'match')
    const adaptive = new AdaptiveLyricTrackerAdapter({ matcher: adaptiveMatcher })
    const adaptiveReplay = replayFixtureCase(corpus.cases[0]!, adaptive)
    expect(adaptiveMatch.mock.calls.length).toBeGreaterThan(
      corpus.cases[0]!.transcriptEvents.length
    )
    expect(adaptiveReplay.predictions.every((item) => item.processingLatencyMs !== null)).toBe(true)

    const evidenceMatcher = createLexicalEvidenceMatcher()
    const evidenceMatch = jest.spyOn(evidenceMatcher, 'match')
    const evidence = new EvidenceMatcherTrackerAdapter({ matcher: evidenceMatcher })
    const wrongSong = corpus.cases.find((fixtureCase) => fixtureCase.id === 'wrong-song')!
    const evidenceReplay = replayFixtureCase(wrongSong, evidence)
    expect(evidenceMatch).toHaveBeenCalledTimes(2)
    expect(evidenceReplay.predictions[0]!.processingLatencyMs).not.toBeNull()

    const manualJump = corpus.cases.find((fixtureCase) => fixtureCase.id === 'manual-jump')!
    const operatorReplay = replayFixtureCase(manualJump, new EvidenceMatcherTrackerAdapter())
    expect(
      operatorReplay.predictions.find((item) => item.tMs === 800)!.processingLatencyMs
    ).toBeNull()
  })

  it('groups scenario metrics in one bounded pass', () => {
    const base = scoreCase(
      'base',
      'clean_vocals',
      [prediction(0, 'TRACKING', 'right')],
      [{ startMs: 0, endMs: 1, state: 'TRACKING', acceptable: [{ lineId: 'right' }] }]
    )
    let classReads = 0
    const metrics = Array.from(
      { length: 100 },
      (_, index) =>
        new Proxy(
          { ...base, caseId: `case-${index}` },
          {
            get(target, property, receiver) {
              if (property === 'scenarioClass') classReads += 1
              return Reflect.get(target, property, receiver)
            }
          }
        )
    )
    expect(groupMetricsByScenario(metrics).get('clean_vocals')).toHaveLength(100)
    expect(classReads).toBeLessThanOrEqual(metrics.length * 2)
  })

  it('uses lexical case IDs to break worst-case metric ties', () => {
    const base = buildSyntheticCorpus().cases[0]!
    const fixture = {
      ...buildSyntheticCorpus(),
      cases: [
        { ...base, id: 'z-case' },
        { ...base, id: 'a-case' }
      ]
    }
    const result = runLyricFollowingHarness({
      fixture,
      trackerDescriptor: {
        id: 'custom:worst-case-test',
        create: () => ({
          reset: (document) => ({
            accepted: true,
            tMs: 0,
            sourceRevision: document.sourceRevision
          }),
          ingestOperator: () => null,
          ingestTranscript: (event) => prediction(event.tMs, 'UNCERTAIN', null)
        })
      }
    })
    expect(result.report.worstCases.lineAccuracy).toBe('a-case')
  })

  it('keeps generated and checked-in fixture bytes identical', () => {
    const expected = `${stableStringify(buildSyntheticCorpus())}\n`
    const actual = readFileSync(
      join(root, 'scripts/lyric-following-benchmark/fixtures/synthetic-corpus.v2.json'),
      'utf8'
    )
    expect(actual).toBe(expected)
    expect(parseFixtureBundle(JSON.parse(actual))).toEqual(buildSyntheticCorpus())
  })

  it.each([
    ['evidence-matcher-v1', 19],
    ['adaptive-tracker-v1', 19]
  ] as const)(
    '%s has deterministic file/in-memory evidence apart from measured latency',
    (trackerId, expectedSamples) => {
      const fixture = buildSyntheticCorpus()
      const memory = runLyricFollowingHarness({
        fixture,
        trackerId,
        processingLatencyMode: 'runtime'
      })
      const file = runLyricFollowingHarness({
        fixture,
        fixturePath: '/fixture.json',
        trackerId,
        processingLatencyMode: 'runtime'
      })
      expect(deterministicReportProjection(file.report)).toEqual(
        deterministicReportProjection(memory.report)
      )
      expect(file.report.aggregate.observations.processingLatency).toEqual(
        expect.objectContaining({ mode: 'runtime', nondeterministic: true })
      )
      expect(file.report.aggregate.observations.processingLatency.samplesMs).toHaveLength(
        expectedSamples
      )
    }
  )

  it('strictly rejects unknown report fields', () => {
    const report = runLyricFollowingHarness().report
    const firstMetric = report.metrics[0]!
    const firstClass = firstMetric.scenarioClass
    const mutations = [
      { ...report, unexpected: true },
      { ...report, configuration: { ...report.configuration, unexpected: true } },
      { ...report, provenance: { ...report.provenance, unexpected: true } },
      { ...report, aggregate: { ...report.aggregate, unexpected: true } },
      {
        ...report,
        aggregate: {
          ...report.aggregate,
          weights: { ...report.aggregate.weights, unexpected: true }
        }
      },
      {
        ...report,
        aggregate: {
          ...report.aggregate,
          observations: {
            processingLatency: {
              ...report.aggregate.observations.processingLatency,
              unexpected: true
            }
          }
        }
      },
      { ...report, metrics: [{ ...firstMetric, unexpected: true }, ...report.metrics.slice(1)] },
      {
        ...report,
        metrics: [
          {
            ...firstMetric,
            scoringEvidence: { ...firstMetric.scoringEvidence, unexpected: true }
          },
          ...report.metrics.slice(1)
        ]
      },
      {
        ...report,
        metrics: [
          {
            ...firstMetric,
            scoringEvidence: {
              ...firstMetric.scoringEvidence,
              predictions: [
                { ...firstMetric.scoringEvidence.predictions[0]!, unexpected: true },
                ...firstMetric.scoringEvidence.predictions.slice(1)
              ]
            }
          },
          ...report.metrics.slice(1)
        ]
      },
      {
        ...report,
        perScenarioClass: {
          ...report.perScenarioClass,
          [firstClass]: { ...report.perScenarioClass[firstClass]!, unexpected: true }
        }
      }
    ]
    for (const mutation of mutations) {
      expect(() => parseLyricFollowingReport(mutation)).toThrow()
    }
  })

  it('rejects consistent case forgeries despite refreshed aggregates and worst cases', () => {
    const source = runLyricFollowingHarness().report
    const mutations: ((report: typeof source) => void)[] = [
      (report) => {
        const metric = report.metrics[0]!
        metric.weights.lineCorrectDurationMs += 1
        metric.lineAccuracy =
          metric.weights.lineCorrectDurationMs / metric.weights.trackingDurationMs
      },
      (report) => {
        const metric = report.metrics[0]!
        metric.weights.calibrationSquaredErrorWeight += 1
        metric.brierScore =
          metric.weights.calibrationSquaredErrorWeight / metric.weights.calibrationWeightMs
      },
      (report) => {
        report.metrics[0]!.falseMatchCount += 1
      },
      (report) => {
        const metric = report.metrics.find((candidate) => candidate.weights.transitionAttempts > 0)!
        metric.transitionRecords.push({
          intervalIndex: 999,
          startMs: 0,
          censorMs: 1,
          outcome: 'right_censored',
          latencyMs: null
        })
        metric.weights.transitionAttempts += 1
        metric.transitionSuccessRate =
          metric.weights.transitionSuccesses / metric.weights.transitionAttempts
      },
      (report) => {
        const metric = report.metrics[0]!
        const bin = metric.calibrationBins.find(
          (candidate) => candidate.weightMs > candidate.correctWeightMs
        )!
        bin.correctWeightMs += 1
        bin.accuracy = bin.correctWeightMs / bin.weightMs
        Object.assign(
          metric,
          deriveMetricValues(
            metric.weights,
            metric.calibrationBins,
            metric.falseAdvanceCount,
            metric.falseMatchCount
          )
        )
      }
    ]
    for (const mutate of mutations) {
      const report = structuredClone(source)
      mutate(report)
      report.aggregate = aggregateMetrics(report.metrics)
      for (const scenarioClass of LYRIC_FOLLOWING_SCENARIO_CLASSES) {
        const members = report.metrics.filter((metric) => metric.scenarioClass === scenarioClass)
        if (members.length > 0) report.perScenarioClass[scenarioClass] = aggregateMetrics(members)
        else delete report.perScenarioClass[scenarioClass]
      }
      report.worstCases = buildWorstCases(report.metrics)
      expect(() => parseLyricFollowingReport(report)).toThrow(/independent rescoring/)
    }
  })

  it('rejects coordinated outer identity and class mutations bound to primitive evidence', () => {
    const source = runLyricFollowingHarness().report

    const identityForgery = structuredClone(source)
    const previousId = identityForgery.metrics[0]!.caseId
    identityForgery.metrics[0]!.caseId = '000-forged-case'
    identityForgery.metrics.sort((a, b) => a.caseId.localeCompare(b.caseId))
    identityForgery.worstCases = Object.fromEntries(
      Object.entries(identityForgery.worstCases).map(([key, caseId]) => [
        key,
        caseId === previousId ? '000-forged-case' : caseId
      ])
    )
    expect(() => parseLyricFollowingReport(identityForgery)).toThrow(
      /exactly match outer metric identity/
    )

    const classForgery = structuredClone(source)
    const metric = classForgery.metrics[0]!
    metric.scenarioClass = metric.scenarioClass === 'clean_vocals' ? 'asr_noise' : 'clean_vocals'
    for (const scenarioClass of LYRIC_FOLLOWING_SCENARIO_CLASSES) {
      const members = classForgery.metrics.filter(
        (candidate) => candidate.scenarioClass === scenarioClass
      )
      if (members.length > 0) {
        classForgery.perScenarioClass[scenarioClass] = aggregateMetrics(members)
      } else {
        delete classForgery.perScenarioClass[scenarioClass]
      }
    }
    classForgery.worstCases = buildWorstCases(classForgery.metrics)
    expect(() => parseLyricFollowingReport(classForgery)).toThrow(
      /exactly match outer metric identity/
    )
  })

  it('rejects line-less tracking evidence in otherwise shaped reports', () => {
    const report = runLyricFollowingHarness().report
    const metric = report.metrics.find((candidate) =>
      candidate.scoringEvidence.groundTruth.some((interval) => interval.state === 'TRACKING')
    )!
    const interval = metric.scoringEvidence.groundTruth.find(
      (candidate) => candidate.state === 'TRACKING'
    )!
    interval.acceptable = [{ slideId: 'forged-slide-only' }]
    expect(() => parseLyricFollowingReport(report)).toThrow(/non-empty lineId/)
  })

  it('produces portable byte-stable deterministic reports', () => {
    const first = runLyricFollowingHarness({
      trackerId: 'adaptive-tracker-v1',
      fixturePath: 'fixtures/synthetic-corpus.v2.json',
      processingLatencyMode: 'disabled'
    })
    const second = runLyricFollowingHarness({
      trackerId: 'adaptive-tracker-v1',
      fixturePath: 'fixtures/synthetic-corpus.v2.json',
      processingLatencyMode: 'disabled'
    })
    expect(first.json).toBe(second.json)
    expect(first.json).not.toContain('/home/')
    expect(first.report.aggregate.observations.processingLatency).toEqual(
      expect.objectContaining({ mode: 'disabled', nondeterministic: false, samplesMs: [] })
    )
  })

  it('rejects normalized and symlinked runtime paths inside checked reports', () => {
    const root = mkdtempSync(join(tmpdir(), 'vrs313-output-'))
    const reports = join(root, 'reports')
    const alias = join(root, 'reports-alias')
    mkdirSync(reports)
    symlinkSync(reports, alias, 'dir')
    try {
      const bypasses = [
        reports,
        join(reports, '.'),
        join(reports, 'nested', '..', 'runtime'),
        resolve(reports),
        join(reports, '..', 'reports'),
        join(alias, 'runtime')
      ]
      for (const output of bypasses) {
        expect(() => resolveOutputDirectory(output, reports, true)).toThrow(
          /inside checked-in reports/
        )
      }
      expect(resolveOutputDirectory(join(root, 'runtime'), reports, true)).toBe(
        join(root, 'runtime')
      )
      expect(resolveOutputDirectory(reports, reports, false)).toBe(reports)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('projects only explicitly runtime nondeterministic observations', () => {
    const disabled = runLyricFollowingHarness().report
    const disabledProjection = deterministicReportProjection(disabled) as typeof disabled
    expect(disabledProjection.aggregate.observations.processingLatency.mode).toBe('disabled')

    const runtime = runLyricFollowingHarness({ processingLatencyMode: 'runtime' }).report
    const augmented = structuredClone(runtime) as typeof runtime & {
      observations?: Record<string, unknown>
    }
    augmented.observations = {
      deterministicFutureObservation: {
        mode: 'deterministic',
        nondeterministic: false,
        value: 7
      }
    }
    const projection = deterministicReportProjection(augmented) as Record<string, unknown>
    expect(projection.observations).toEqual(augmented.observations)
    expect(
      ((projection.aggregate as Record<string, unknown>).observations as Record<string, unknown>)
        .processingLatency
    ).toBeUndefined()
    const projectedMetrics = projection.metrics as typeof runtime.metrics
    expect(
      projectedMetrics
        .flatMap((metric) => metric.scoringEvidence.predictions)
        .every((prediction) => prediction.processingLatencyMs === null)
    ).toBe(true)
  })

  it.each(['lexical-baseline-v1', 'evidence-matcher-v1', 'adaptive-tracker-v1'] as const)(
    '%s checked-in report exactly matches portable deterministic output',
    (trackerId) => {
      const generated = runLyricFollowingHarness({
        trackerId,
        fixturePath: 'fixtures/synthetic-corpus.v2.json',
        processingLatencyMode: 'disabled'
      })
      const checkedIn = readFileSync(
        join(root, `scripts/lyric-following-benchmark/reports/${trackerId}.report.v2.json`),
        'utf8'
      )
      expect(checkedIn).toBe(`${generated.json}\n`)
      expect(checkedIn).not.toMatch(/"fixturePath": "\//)
    }
  )

  it('rejects malformed prediction confidence and latency', () => {
    expect(() =>
      scoreCase(
        'invalid',
        'clean_vocals',
        [{ ...prediction(0, 'UNCERTAIN', null), confidence: Number.NaN }],
        [{ startMs: 0, endMs: 1, state: 'UNCERTAIN', acceptable: [] }]
      )
    ).toThrow(/confidence/)
  })

  it('creates all tracker factories', () => {
    expect(resolveTrackerFactory('adaptive-tracker-v1')()).toBeDefined()
    expect(() =>
      runLyricFollowingHarness({
        trackerDescriptor: {
          id: 'adaptive-tracker-v1',
          create: createLexicalBaselineTracker
        } as unknown as CustomLyricFollowingTrackerDescriptor
      })
    ).toThrow(/custom:\*/)
  })

  it('rejects non-monotonic events', () => {
    const corpus = buildSyntheticCorpus()
    const broken: LyricFollowingFixtureBundle = {
      ...corpus,
      cases: [
        {
          ...corpus.cases[0]!,
          transcriptEvents: [
            { tMs: 10, snapshot: snapshotFromCommitted('a') },
            { tMs: 5, snapshot: snapshotFromCommitted('b') }
          ]
        }
      ]
    }
    expect(() => parseFixtureBundle(broken)).toThrow(FixtureValidationError)
  })
})

describe('instrumental grace replay through the bound coordinator', () => {
  afterEach(() => {
    jest.useRealTimers()
  })
  it.each([
    [1500, 5, 0],
    [2000, 4, 0],
    [2500, 1, 0],
    [3000, 0, 1],
    [4000, 0, 2]
  ])('measures false and missed transitions at %i ms', (delay, falseCount, missedCount) => {
    jest.useFakeTimers()
    const replay = (gap: number): boolean => {
      const session = createLyricTrackingCoordinator({ instrumentalSilenceDelayMs: delay })
      const bound = session.bindLiveSong({
        itemId: 'song',
        songId: 'song',
        lyrics: 'First line\nSecond line'
      })
      session.manualAnchor({ slideId: bound.document!.slides[0]!.slideId })
      expect(session.getSnapshot().tracker?.mode).toBe('TRACKING')
      const base = { backend: 'silero' as const, reason: 'vad' as const }
      session.ingestVadEvent({ ...base, type: 'speechEnd', audioTimeMs: 0, wallTimeMs: Date.now() })
      jest.advanceTimersByTime(gap)
      const mode = session.getSnapshot().tracker?.mode
      session.ingestVadEvent({
        ...base,
        type: 'speechStart',
        audioTimeMs: gap,
        wallTimeMs: Date.now()
      })
      jest.advanceTimersByTime(delay)
      expect(session.getSnapshot().tracker?.mode).toBe(
        mode === 'INSTRUMENTAL' ? 'REACQUIRING' : 'TRACKING'
      )
      session.stop()
      return mode === 'INSTRUMENTAL'
    }
    expect([250, 1500, 2000, 2112, 2499, 2800].filter(replay)).toHaveLength(falseCount)
    expect([2500, 3500, 4000, 8000, 16000].filter((ms) => !replay(ms))).toHaveLength(missedCount)
  })
})
