import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildSyntheticLiveScriptureCorpus,
  parseLiveScriptureFixtureBundle,
  replayLiveScriptureCase,
  runLiveScriptureHarness
} from '../../../../tests/harnesses/liveSuggestions/replay'

const gatesPath = join(
  __dirname,
  '../../../../scripts/live-scripture-benchmark/end-to-end-gates.v1.json'
)

describe('live scripture e2e replay (VRS-317)', () => {
  it('replays an explicit reference through cards and operator without Live mutation', () => {
    const bundle = buildSyntheticLiveScriptureCorpus()
    const explicit = bundle.cases.find((row) => row.id === 'dev_explicit_john_3_16')
    expect(explicit).toBeDefined()
    const report = replayLiveScriptureCase(explicit!)
    expect(report.searches.length).toBeGreaterThan(0)
    expect(report.visibleCardIdsAtEnd).toContain('JHN.3.16')
    expect(report.usefulHit).toBe(true)
    expect(report.timeToUsefulMs).toBe(1200)
    expect(report.operators).toEqual([
      {
        tMs: 2000,
        type: 'accept',
        refId: 'JHN.3.16',
        mutatedLive: false,
        mutatedPreview: false
      }
    ])
    expect(report.factualOutcome.liveRefId).toBeNull()
    expect(report.traceSchema).toBe('live-scripture-e2e-trace.v1')
  })

  it('reports diagnosable abstention when semantic enrichment is unavailable', () => {
    const bundle = buildSyntheticLiveScriptureCorpus()
    const degraded = bundle.cases.find((row) => row.id === 'dev_semantic_unavailable_abstain')
    expect(degraded).toBeDefined()
    const report = replayLiveScriptureCase(degraded!)
    expect(report.abstained).toBe(true)
    expect(report.usefulHit).toBe(false)
    expect(report.diagnosableFailure).toBe('semantic_unavailable')
    expect(report.searches[0]?.semanticOutcome).toBe('unavailable')
  })

  it('aggregates a harness report that cannot enable automation', () => {
    const report = runLiveScriptureHarness(buildSyntheticLiveScriptureCorpus(), {
      generatedAt: '2026-09-02T00:00:00.000Z'
    })
    expect(report.summary.caseCount).toBe(9)
    expect(report.summary.developmentCount).toBe(9)
    expect(report.summary.heldOutCount).toBe(0)
    expect(report.automation.allowAutoSelect).toBe(false)
    expect(report.automation.allowAutoDisplayScripture).toBe(false)
    expect(report.thresholdAuthority).toBe('vrs-216')
  })

  it('covers every required development scenario class', () => {
    const classes = new Set(
      buildSyntheticLiveScriptureCorpus().cases.map((row) => row.scenarioClass)
    )
    for (const required of [
      'explicit_ref',
      'paraphrase',
      'noisy',
      'revised',
      'long_session',
      'wrong_book',
      'semantic_unavailable',
      'semantic_late',
      'manual_override'
    ] as const) {
      expect(classes.has(required)).toBe(true)
    }
  })

  it('validates the checked-in synthetic fixture JSON', () => {
    const fixturePath = join(
      __dirname,
      '../../../../scripts/live-scripture-benchmark/fixtures/synthetic-corpus.v1.json'
    )
    const parsed = parseLiveScriptureFixtureBundle(JSON.parse(readFileSync(fixturePath, 'utf8')))
    expect(parsed.cases).toHaveLength(9)
  })
})

describe('end-to-end-gates.v1.json (VRS-317)', () => {
  it('freezes minimums and keeps automation authority on VRS-216', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      policyVersion: string
      automation: { allowAutoSelect: boolean; allowAutoDisplayScripture: boolean }
      minimums: {
        development: { minCaseCount: number; requiredScenarioClasses: string[] }
        heldOut: { minCaseCount: number }
      }
      stages: { endToEnd: { maxTimeToUsefulMs: number } }
      packagedProfiles: unknown[]
      vrs216Export: { traceSchema: string; thresholdAuthority: string }
    }
    expect(gates.policyVersion).toBe('v1')
    expect(gates.automation.allowAutoSelect).toBe(false)
    expect(gates.automation.allowAutoDisplayScripture).toBe(false)
    expect(gates.minimums.development.minCaseCount).toBeGreaterThanOrEqual(8)
    expect(gates.minimums.development.requiredScenarioClasses).toEqual(
      expect.arrayContaining([
        'explicit_ref',
        'paraphrase',
        'noisy',
        'revised',
        'long_session',
        'wrong_book',
        'semantic_unavailable',
        'semantic_late',
        'manual_override'
      ])
    )
    expect(gates.minimums.heldOut.minCaseCount).toBe(0)
    expect(gates.stages.endToEnd.maxTimeToUsefulMs).toBeGreaterThan(0)
    expect(gates.packagedProfiles).toEqual([])
    expect(gates.vrs216Export.thresholdAuthority).toBe('vrs-216')
    expect(gates.vrs216Export.traceSchema).toBe('live-scripture-e2e-trace.v1')
  })
})
