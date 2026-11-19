import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  evaluateFailClosed,
  evaluateServiceUnderstandingGates,
  isFactualReviewUsable,
  isLiveProvisionalAllowed,
  isLiveProvisionalCapabilityBlocked,
  SERVICE_UNDERSTANDING_CAPABILITY_RECORD,
  type ServiceUnderstandingCapabilityPolicy,
  type ServiceUnderstandingGateReportLike,
  type ServiceUnderstandingThresholds
} from '../../../../tests/harnesses/serviceUnderstanding/gates'
import { liveProvisionalEnabled as topicsLive } from '../../../../src/main/serviceUnderstanding/topicDetectionHost'
import { liveProvisionalEnabled as factsLive } from '../../../../src/main/serviceUnderstanding/serviceFactsHost'
import { liveProvisionalEnabled as notesLive } from '../../../../src/main/serviceUnderstanding/serviceNotesHost'

const policyPath = join(
  __dirname,
  '../../../../scripts/service-understanding-benchmark/capability-policy.v1.json'
)
const thresholdsPath = join(
  __dirname,
  '../../../../scripts/service-understanding-benchmark/thresholds.v1.json'
)

function loadPolicy(): ServiceUnderstandingCapabilityPolicy {
  return JSON.parse(readFileSync(policyPath, 'utf8')) as ServiceUnderstandingCapabilityPolicy
}

function loadThresholds(): ServiceUnderstandingThresholds {
  return JSON.parse(readFileSync(thresholdsPath, 'utf8')) as ServiceUnderstandingThresholds
}

function baseReport(
  overrides: Partial<ServiceUnderstandingGateReportLike['aggregate']> = {}
): ServiceUnderstandingGateReportLike {
  return {
    version: 1,
    semanticsId: 'service-understanding-phase-v1',
    evidenceDesignation: 'synthetic-regression',
    configuration: {
      recognizerId: 'heuristic-baseline-v1',
      fixturePath: 'fixtures/synthetic-corpus.v1.json',
      platform: 'linux'
    },
    aggregate: {
      microF1: 0.99,
      macroF1: 0.99,
      abstentionRecall: 1,
      boundaryErrorMeanUs: 8_000_000,
      topic: { boundaryF1: 0, labelAccuracy: 0 },
      extraction: { precision: 1, recall: 1 },
      noteEvidence: { citationCoverage: 0.5, unsupportedClaimRate: 0.5 },
      ...overrides
    }
  }
}

describe('evaluateServiceUnderstandingGates (VRS-227)', () => {
  it('PASSes phase/facts/notes/review and BLOCKs topics + liveProvisional on synthetic floors', () => {
    const evaluation = evaluateServiceUnderstandingGates({
      report: baseReport(),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })

    const byId = Object.fromEntries(
      evaluation.capabilities.map((row) => [row.capability, row.decision])
    )
    expect(byId.phase).toBe('PASS')
    expect(byId.timeline).toBe('DEFER')
    expect(byId.planAlignment).toBe('DEFER')
    expect(byId.topics).toBe('BLOCKED')
    expect(byId.facts).toBe('PASS')
    expect(byId.notes).toBe('PASS')
    expect(byId.liveProvisional).toBe('BLOCKED')
    expect(byId.review).toBe('PASS')
    expect(evaluation.failClosed.factualReviewUsable).toBe(true)
    expect(evaluation.exitNonZero).toBe(false)
  })

  it('exits non-zero when required synthetic phase regression fails', () => {
    const evaluation = evaluateServiceUnderstandingGates({
      report: baseReport({ microF1: 0.2, macroF1: 0.2 }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'phase')?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
    expect(evaluation.exitReasons.some((r) => r.includes('phase'))).toBe(true)
  })

  it('exits non-zero when required facts regression fails', () => {
    const evaluation = evaluateServiceUnderstandingGates({
      report: baseReport({
        extraction: { precision: 0.1, recall: 0.1 }
      }),
      policy: loadPolicy(),
      thresholds: loadThresholds()
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'facts')?.decision).toBe('BLOCKED')
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('never PASSes liveProvisional even if liveGatePass is asserted', () => {
    const evaluation = evaluateServiceUnderstandingGates({
      report: baseReport(),
      policy: loadPolicy(),
      thresholds: loadThresholds(),
      liveGatePass: true,
      liveProvisionalEnabled: false
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'liveProvisional')?.decision).toBe(
      'BLOCKED'
    )
  })

  it('BLOCKs review and exits when policy gates factual review off', () => {
    const policy = loadPolicy()
    policy.failClosed.factualReviewGatedOffByCapabilityFailure = true
    const evaluation = evaluateServiceUnderstandingGates({
      report: baseReport(),
      policy,
      thresholds: loadThresholds()
    })
    expect(evaluation.capabilities.find((r) => r.capability === 'review')?.decision).toBe('BLOCKED')
    expect(evaluation.failClosed.factualReviewUsable).toBe(false)
    expect(evaluation.exitNonZero).toBe(true)
  })

  it('keeps checked-in policy pins and forceLiveProvisionalBlocked', () => {
    const policy = loadPolicy()
    expect(policy.policyVersion).toBe('v1')
    expect(policy.evidenceDesignation).toBe('synthetic-regression-only')
    expect(policy.vrs227.forceLiveProvisionalBlocked).toBe(true)
    expect(policy.vrs227.approvedLiveProvisional).toBe(false)
    expect(policy.capabilities.liveProvisional.decision).toBe('BLOCKED')
    expect(policy.proceduralGates.twoHourConcurrentLive.decision).toBe('DEFER')
    expect(policy.proceduralGates.packagedWindows.decision).toBe('DEFER')
  })
})

describe('fail-closed factual review (VRS-227)', () => {
  it('keeps factual review usable when interpreted capabilities are BLOCKED', () => {
    expect(
      isFactualReviewUsable({
        reviewDecision: 'PASS',
        factualReviewGatedOffByCapabilityFailure: false
      })
    ).toBe(true)

    const failClosed = evaluateFailClosed({
      capabilities: [
        { capability: 'phase', decision: 'BLOCKED' },
        { capability: 'topics', decision: 'BLOCKED' },
        { capability: 'notes', decision: 'BLOCKED' },
        { capability: 'liveProvisional', decision: 'BLOCKED' },
        { capability: 'review', decision: 'PASS' }
      ]
    })
    expect(failClosed.interpretedOrSynthesizedBlocked).toBe(true)
    expect(failClosed.factualReviewUsable).toBe(true)
  })

  it('does not allow live provisional under the frozen capability record', () => {
    expect(isLiveProvisionalCapabilityBlocked()).toBe(true)
    expect(
      isLiveProvisionalAllowed({
        liveProvisionalDecision:
          SERVICE_UNDERSTANDING_CAPABILITY_RECORD.capabilities.liveProvisional.decision,
        approvedLiveProvisional: SERVICE_UNDERSTANDING_CAPABILITY_RECORD.approvedLiveProvisional,
        liveProvisionalEnabledConst: topicsLive
      })
    ).toBe(false)
  })
})

describe('liveProvisional host locks (VRS-227)', () => {
  it('keeps liveProvisionalEnabled=false on notes/facts/topics hosts', () => {
    expect(topicsLive).toBe(false)
    expect(factsLive).toBe(false)
    expect(notesLive).toBe(false)
  })
})
