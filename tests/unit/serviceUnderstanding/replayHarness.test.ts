import {
  buildSyntheticCorpus,
  createHeuristicBaselineRecognizer,
  FixtureValidationError,
  parseFixtureBundle,
  replayFixtureCase,
  runServiceUnderstandingHarness,
  scorePhaseCase,
  SERVICE_UNDERSTANDING_SCENARIO_CLASSES,
  stableStringify,
  type ServiceUnderstandingFixtureBundle,
  type ServiceUnderstandingPrediction
} from '../../../src/shared/serviceUnderstanding/replay'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(__dirname, '../../..')

function prediction(
  serviceUs: number,
  phase: ServiceUnderstandingPrediction['phase'],
  confidence = 0.8
): ServiceUnderstandingPrediction {
  return {
    serviceUs,
    phase,
    confidence,
    evidenceIds: [],
    topicId: null,
    processingLatencyMs: null
  }
}

describe('service-understanding replay Slice A', () => {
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

  it('treats UNCERTAIN predictions as abstention separate from classification error', () => {
    const metrics = scorePhaseCase(
      'abstain',
      'uncertain',
      [prediction(0, 'UNCERTAIN')],
      [{ startServiceUs: 0, endServiceUs: 100, phase: 'SERMON' }]
    )
    expect(metrics.microF1).toBeNull()
    expect(metrics.abstentionPrecision).toBeNull()
    expect(metrics.abstentionRecall).toBe(0)
    expect(metrics.weights.abstentionFnUs).toBe(100)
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
})
