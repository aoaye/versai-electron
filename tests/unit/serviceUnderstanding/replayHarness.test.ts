import {
  buildSyntheticCorpus,
  createHeuristicBaselineRecognizer,
  FixtureValidationError,
  heuristicPredictedEvidenceIds,
  isCiFixturePath,
  loadLocalConsentedFixture,
  parseFixtureBundle,
  replayFixtureCase,
  runServiceUnderstandingHarness,
  sampleResourceMetrics,
  scoreExtractionCase,
  scoreNoteEvidenceCase,
  scorePhaseCase,
  scoreTopicCase,
  SERVICE_UNDERSTANDING_SCENARIO_CLASSES,
  stableStringify,
  toReplayTranscriptSegment,
  validateLocalConsentedFixture,
  type ServiceUnderstandingFixtureBundle,
  type ServiceUnderstandingPrediction
} from '../../../tests/harnesses/serviceUnderstanding/replay'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(__dirname, '../../..')

function prediction(
  serviceUs: number,
  phase: ServiceUnderstandingPrediction['phase'],
  confidence = 0.8,
  topicId: string | null = null
): ServiceUnderstandingPrediction {
  return {
    serviceUs,
    phase,
    confidence,
    evidenceIds: [],
    topicId,
    processingLatencyMs: null
  }
}

describe('service-understanding replay harness', () => {
  it('parses the synthetic corpus and rejects unknown keys', () => {
    const corpus = buildSyntheticCorpus()
    expect(parseFixtureBundle(corpus).cases.length).toBeGreaterThan(0)
    expect(() =>
      parseFixtureBundle({
        ...corpus,
        extra: true
      })
    ).toThrow(FixtureValidationError)
    expect(() =>
      parseFixtureBundle({
        ...corpus,
        cases: [
          {
            ...corpus.cases[0]!,
            unexpectedField: 1
          }
        ]
      })
    ).toThrow(FixtureValidationError)
  })

  it('rejects overlapping or non-positive phase ground truth', () => {
    const corpus = buildSyntheticCorpus()
    const broken: ServiceUnderstandingFixtureBundle = {
      ...corpus,
      cases: [
        {
          ...corpus.cases[0]!,
          id: 'broken-overlap',
          groundTruthPhases: [
            { startServiceUs: 0, endServiceUs: 100, phase: 'WORSHIP' },
            { startServiceUs: 50, endServiceUs: 200, phase: 'PRAYER' }
          ]
        }
      ]
    }
    expect(() => parseFixtureBundle(broken)).toThrow(/non-overlapping/)
  })

  it('rejects non-monotonic serviceUs streams', () => {
    const corpus = buildSyntheticCorpus()
    const broken: ServiceUnderstandingFixtureBundle = {
      ...corpus,
      cases: [
        {
          ...corpus.cases[0]!,
          id: 'broken-mono',
          factualEvents: [corpus.cases[0]!.factualEvents[1]!, corpus.cases[0]!.factualEvents[0]!]
        }
      ]
    }
    expect(() => parseFixtureBundle(broken)).toThrow(/non-decreasing/)
  })

  it('refuses local_consented provenance on the CI path', () => {
    const corpus = buildSyntheticCorpus()
    expect(() =>
      parseFixtureBundle({
        ...corpus,
        provenance: {
          ...corpus.provenance,
          source: 'local_consented',
          consent: 'local-only-consent-record'
        }
      })
    ).toThrow(/local_consented/)
    expect(
      parseFixtureBundle(
        {
          ...corpus,
          provenance: {
            ...corpus.provenance,
            source: 'local_consented',
            consent: 'local-only-consent-record'
          }
        },
        { allowLocalConsented: true }
      ).provenance.source
    ).toBe('local_consented')
  })

  it('covers every required scenario class', () => {
    const corpus = buildSyntheticCorpus()
    const present = new Set(corpus.cases.map((c) => c.scenarioClass))
    for (const scenarioClass of SERVICE_UNDERSTANDING_SCENARIO_CLASSES) {
      expect(present.has(scenarioClass)).toBe(true)
    }
  })

  it('requires a fresh recognizer identity per case', () => {
    const corpus = buildSyntheticCorpus()
    const shared = createHeuristicBaselineRecognizer()
    expect(() =>
      runServiceUnderstandingHarness({
        fixture: corpus,
        recognizerDescriptor: { id: 'custom:shared-test', create: () => shared }
      })
    ).toThrow(/reused an identity/)
  })

  it('replays deterministically (identical JSON bytes)', () => {
    const first = runServiceUnderstandingHarness({
      processingLatencyMode: 'disabled'
    })
    const second = runServiceUnderstandingHarness({
      processingLatencyMode: 'disabled'
    })
    expect(first.json).toBe(second.json)
    expect(JSON.parse(first.json)).toEqual(first.report)
  })

  it('tie-breaks equal timestamps operator/plan before factual before transcript before correction', () => {
    const caseFixture = buildSyntheticCorpus().cases.find(
      (c) => c.id === 'plan-deviation-skip-reorder'
    )!
    const replay = replayFixtureCase(caseFixture, createHeuristicBaselineRecognizer())
    const atBoundary = replay.timeline.filter((event) => event.serviceUs === 100_000_000)
    expect(atBoundary.map((event) => event.kind)).toEqual(['operator', 'factual'])
  })

  it('scores phase metrics on tiny labelled windows', () => {
    const metrics = scorePhaseCase(
      'tiny',
      'phase_coverage',
      [prediction(0, 'WORSHIP'), prediction(50, 'PRAYER'), prediction(100, 'UNCERTAIN')],
      [
        { startServiceUs: 0, endServiceUs: 50, phase: 'WORSHIP' },
        { startServiceUs: 50, endServiceUs: 100, phase: 'PRAYER' },
        { startServiceUs: 100, endServiceUs: 150, phase: 'UNCERTAIN' }
      ]
    )
    expect(metrics.microF1).toBe(1)
    expect(metrics.macroF1).toBe(1)
    expect(metrics.abstentionPrecision).toBe(1)
    expect(metrics.abstentionRecall).toBe(1)
    expect(metrics.labelledDurationUs).toBe(150)
    expect(metrics.topic.boundaryF1).toBeNull()
    expect(metrics.extraction.precision).toBeNull()
  })

  it('treats false abstention as FP and failed abstention as FN (lyric semantics)', () => {
    const falseAbstention = scorePhaseCase(
      'false-abstain',
      'uncertain',
      [prediction(0, 'UNCERTAIN')],
      [{ startServiceUs: 0, endServiceUs: 100, phase: 'SERMON' }]
    )
    expect(falseAbstention.microF1).toBeNull()
    expect(falseAbstention.abstentionPrecision).toBe(0)
    expect(falseAbstention.abstentionRecall).toBeNull()
    expect(falseAbstention.weights.abstentionFpUs).toBe(100)
    expect(falseAbstention.weights.abstentionFnUs).toBe(0)

    const failedAbstention = scorePhaseCase(
      'failed-abstain',
      'uncertain',
      [prediction(0, 'WORSHIP')],
      [{ startServiceUs: 0, endServiceUs: 100, phase: 'UNCERTAIN' }]
    )
    expect(failedAbstention.abstentionPrecision).toBeNull()
    expect(failedAbstention.abstentionRecall).toBe(0)
    expect(failedAbstention.weights.abstentionFnUs).toBe(100)
    expect(failedAbstention.weights.abstentionFpUs).toBe(0)
  })

  it('counts null/sparse predictions as misses for named phases and abstention recall', () => {
    const sparseNamed = scorePhaseCase(
      'sparse-named',
      'phase_coverage',
      [prediction(50, 'SERMON')],
      [{ startServiceUs: 0, endServiceUs: 100, phase: 'SERMON' }]
    )
    expect(sparseNamed.weights.uncoveredDurationUs).toBe(50)
    expect(sparseNamed.weights.perPhaseFnUs.SERMON).toBe(50)
    expect(sparseNamed.weights.perPhaseTpUs.SERMON).toBe(50)

    const sparseUncertain = scorePhaseCase(
      'sparse-uncertain',
      'uncertain',
      [prediction(50, 'UNCERTAIN')],
      [{ startServiceUs: 0, endServiceUs: 100, phase: 'UNCERTAIN' }]
    )
    expect(sparseUncertain.weights.uncoveredDurationUs).toBe(50)
    expect(sparseUncertain.weights.abstentionFnUs).toBe(50)
    expect(sparseUncertain.weights.abstentionTpUs).toBe(50)
    expect(sparseUncertain.abstentionRecall).toBe(0.5)
  })

  it('rejects corrections that supersede unknown or later segments', () => {
    const corpus = buildSyntheticCorpus()
    const base = corpus.cases.find((c) => c.id === 'corrections-supersession')!
    expect(() =>
      parseFixtureBundle({
        ...corpus,
        cases: [
          {
            ...base,
            corrections: [
              {
                id: 'bad',
                startServiceUs: 30_000_000,
                text: 'x',
                supersedesSegmentId: 'missing-seg'
              }
            ]
          }
        ]
      })
    ).toThrow(/unknown segment/i)

    expect(() =>
      parseFixtureBundle({
        ...corpus,
        cases: [
          {
            ...base,
            corrections: [
              {
                id: 'early',
                startServiceUs: 1_000_000,
                text: 'too early',
                supersedesSegmentId: base.transcriptSegments[0]!.id
              }
            ]
          }
        ]
      })
    ).toThrow(/must be >= superseded/i)
  })

  it('adapts VRS-218 TranscriptSegment fields onto the replay timeline', () => {
    const replay = toReplayTranscriptSegment({
      id: 'seg-1',
      text: 'hello',
      startServiceUs: 42,
      endServiceUs: 99,
      confidence: 0.8,
      language: 'en',
      supersedesSegmentId: null
    })
    expect(replay).toEqual({
      id: 'seg-1',
      startServiceUs: 42,
      text: 'hello',
      endServiceUs: 99,
      confidence: 0.8,
      language: 'en',
      supersedesSegmentId: null
    })
    expect(toReplayTranscriptSegment({ ...replay, startServiceUs: null }).startServiceUs).toBe(0)
  })

  it('matches checked-in synthetic fixture bytes', () => {
    const expected = `${stableStringify(buildSyntheticCorpus())}\n`
    const actual = readFileSync(
      join(root, 'scripts/service-understanding-benchmark/fixtures/synthetic-corpus.v1.json'),
      'utf8'
    )
    expect(actual).toBe(expected)
    expect(parseFixtureBundle(JSON.parse(actual))).toEqual(buildSyntheticCorpus())
  })

  it('redacts private text from default markdown reports', () => {
    const { markdown } = runServiceUnderstandingHarness()
    expect(markdown).not.toMatch(/we praise your name in worship/)
    expect(markdown).not.toMatch(/today the sermon message is about grace/)
    expect(markdown).toMatch(/Source: synthetic/)
  })

  it('includes transcript text in markdown when includePrivateText is true', () => {
    const { markdown } = runServiceUnderstandingHarness({ includePrivateText: true })
    expect(markdown).toMatch(/Private text appendix/)
    expect(markdown).toMatch(/we praise your name in worship/)
    expect(markdown).toMatch(/today the sermon message is about grace/)
  })

  it('scores topic metrics when ground truth topics are present', () => {
    const empty = scoreTopicCase([], [prediction(0, 'WORSHIP', 0.8, 't1')])
    expect(empty.boundaryF1).toBeNull()
    expect(empty.labelAccuracy).toBeNull()

    const scored = scoreTopicCase(
      [
        { startServiceUs: 0, endServiceUs: 50, topicId: 't1', label: 'One' },
        { startServiceUs: 50, endServiceUs: 100, topicId: 't2', label: 'Two' }
      ],
      [prediction(0, 'WORSHIP', 0.8, 't1'), prediction(50, 'SERMON', 0.8, 't2')]
    )
    expect(scored.boundaryF1).toBe(1)
    expect(scored.labelAccuracy).toBe(1)

    // No topicId changes (baseline-style null topics) → complete boundary miss scores 0, not N/A.
    const missed = scoreTopicCase(
      [
        { startServiceUs: 0, endServiceUs: 50, topicId: 't1', label: 'One' },
        { startServiceUs: 50, endServiceUs: 100, topicId: 't2', label: 'Two' }
      ],
      [prediction(0, 'WORSHIP', 0.8, null), prediction(50, 'SERMON', 0.8, null)]
    )
    expect(missed.boundaryF1).toBe(0)
    expect(missed.labelAccuracy).toBe(0)
  })

  it('scores extraction precision/recall with stream-overlap heuristic', () => {
    const segments = [
      {
        id: 'seg-a',
        startServiceUs: 10,
        endServiceUs: 20,
        text: 'a'
      },
      {
        id: 'seg-b',
        startServiceUs: 30,
        endServiceUs: 40,
        text: 'b'
      }
    ]
    const facts = [
      {
        id: 'fact-1',
        startServiceUs: 10,
        endServiceUs: 20,
        claimText: 'claim a',
        evidenceSegmentIds: ['seg-a']
      },
      {
        id: 'fact-2',
        startServiceUs: 30,
        endServiceUs: 40,
        claimText: 'claim b',
        evidenceSegmentIds: ['seg-b', 'seg-missing']
      }
    ]
    expect(heuristicPredictedEvidenceIds(facts[0]!, segments)).toEqual(['seg-a'])
    const metrics = scoreExtractionCase(facts, segments, undefined, [])
    expect(metrics.precision).toBe(1)
    expect(metrics.recall).toBe(2 / 3)
    expect(scoreExtractionCase([], segments).precision).toBeNull()
  })

  it('scores note citation coverage and unsupported claim rate', () => {
    const notes = [
      {
        noteId: 'n1',
        claimText: 'supported',
        citedEvidenceIds: ['seg-a'],
        unsupported: false
      },
      {
        noteId: 'n2',
        claimText: 'bad',
        citedEvidenceIds: ['missing'],
        unsupported: true
      }
    ]
    const metrics = scoreNoteEvidenceCase(
      notes,
      [{ id: 'seg-a', startServiceUs: 0, text: 'x' }],
      undefined,
      []
    )
    expect(metrics.citationCoverage).toBe(0.5)
    expect(metrics.unsupportedClaimRate).toBe(0.5)
    expect(scoreNoteEvidenceCase([], []).citationCoverage).toBeNull()
  })

  it('returns null resource metrics in disabled mode and samples in runtime', () => {
    const disabled = sampleResourceMetrics('disabled')
    expect(disabled.peakRssMb).toBeNull()
    expect(disabled.cpuTimeMs).toBeNull()
    expect(disabled.mode).toBe('disabled')
    expect(disabled.nondeterministic).toBe(false)

    const runtime = sampleResourceMetrics('runtime')
    expect(runtime.peakRssMb).toBeGreaterThan(0)
    expect(runtime.cpuTimeMs).not.toBeNull()
    expect(runtime.mode).toBe('runtime')
    expect(runtime.nondeterministic).toBe(true)
  })

  it('requires consent fields for local_consented and refuses CI fixture path loads', () => {
    const corpus = buildSyntheticCorpus()
    expect(() =>
      validateLocalConsentedFixture(
        {
          ...corpus,
          provenance: {
            ...corpus.provenance,
            source: 'local_consented',
            licence: undefined,
            consent: ''
          }
        },
        { allowLocalConsented: true }
      )
    ).toThrow(/consent/)

    const validLocal = validateLocalConsentedFixture(
      {
        ...corpus,
        provenance: {
          ...corpus.provenance,
          source: 'local_consented',
          consent: 'operator-rehearsal-consent-2026-09-03',
          licence: undefined
        }
      },
      { allowLocalConsented: true }
    )
    expect(validLocal.provenance.source).toBe('local_consented')

    const ciFixture = join(
      root,
      'scripts/service-understanding-benchmark/fixtures/synthetic-corpus.v1.json'
    )
    expect(isCiFixturePath(ciFixture)).toBe(true)
    expect(() => loadLocalConsentedFixture(ciFixture, { allowLocalConsented: true })).toThrow(
      /CI fixture path/
    )

    const dir = mkdtempSync(join(tmpdir(), 'su-local-'))
    const localPath = join(dir, 'local.json')
    writeFileSync(
      localPath,
      `${stableStringify({
        ...corpus,
        provenance: {
          ...corpus.provenance,
          source: 'local_consented',
          consent: 'operator-rehearsal-consent-2026-09-03',
          licence: undefined
        }
      })}\n`,
      'utf8'
    )
    expect(
      loadLocalConsentedFixture(localPath, { allowLocalConsented: true }).provenance.source
    ).toBe('local_consented')
  })

  it('exposes topic/extraction/note metrics on the phase-coverage case', () => {
    const { report } = runServiceUnderstandingHarness({ processingLatencyMode: 'disabled' })
    const coverage = report.metrics.find((metric) => metric.caseId === 'phase-coverage-sunday')
    expect(coverage).toBeDefined()
    expect(coverage!.topic.labelAccuracy).not.toBeNull()
    expect(coverage!.extraction.precision).toBe(1)
    expect(coverage!.extraction.recall).toBe(1)
    expect(coverage!.noteEvidence.citationCoverage).toBe(0.5)
    expect(coverage!.noteEvidence.unsupportedClaimRate).toBe(0.5)
    expect(coverage!.resources.peakRssMb).toBeNull()
    expect(report.aggregate.extraction.precision).not.toBeNull()
  })
})
