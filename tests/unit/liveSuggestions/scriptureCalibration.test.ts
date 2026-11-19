import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isAutomationEnabled,
  automationLevelAvailability,
  listApprovedScriptureAutomationCapabilities,
  SCRIPTURE_AUTOMATION_CALIBRATION,
  isScriptureCapabilityCalibratedPass,
  scriptureCapabilityCalibration
} from '../../../src/shared/liveSuggestions/automation'
import {
  buildSyntheticLiveScriptureCorpus,
  evaluateScriptureCalibration,
  runLiveScriptureHarness
} from '../../../tests/harnesses/liveSuggestions/replay'

const policyPath = join(
  __dirname,
  '../../../scripts/live-scripture-benchmark/capability-policy.v1.json'
)
const gatesPath = join(
  __dirname,
  '../../../scripts/live-scripture-benchmark/end-to-end-gates.v1.json'
)

describe('scripture capability calibration (VRS-216)', () => {
  it('keeps Suggestions Only available without calibrated PASS', () => {
    expect(scriptureCapabilityCalibration('suggestions_only').status).toBe('available_unvalidated')
    expect(isScriptureCapabilityCalibratedPass('suggestions_only')).toBe(false)
    expect(isAutomationEnabled('suggestions_only', 'suggestions')).toBe(true)
  })

  it('blocks auto_select and auto_display independently', () => {
    expect(scriptureCapabilityCalibration('auto_select').status).toBe('blocked')
    expect(scriptureCapabilityCalibration('auto_display').status).toBe('blocked')
    expect(isScriptureCapabilityCalibratedPass('auto_select')).toBe(false)
    expect(isScriptureCapabilityCalibratedPass('auto_display')).toBe(false)
    expect(isAutomationEnabled('auto_display_scripture', 'auto_display_scripture')).toBe(false)
    expect(automationLevelAvailability('auto_display_scripture')).toBe('blocked')
  })

  it('exports no approved automation capabilities under synthetic evidence', () => {
    expect(SCRIPTURE_AUTOMATION_CALIBRATION.evidenceDesignation).toBe('synthetic-regression-only')
    expect(listApprovedScriptureAutomationCapabilities()).toEqual([])
  })

  it('keeps the checked-in capability policy fixture fail-closed for VRS-217', () => {
    const policy = JSON.parse(readFileSync(policyPath, 'utf8')) as {
      evidenceDesignation: string
      capabilities: Record<string, { status: string }>
      exportDefaults: { includeRawTranscript: boolean; includeRawAudio: boolean }
      vrs217: { approvedCapabilities: string[] }
    }
    expect(policy.evidenceDesignation).toBe('synthetic-regression-only')
    expect(policy.capabilities.suggestions_only.status).toBe('available_unvalidated')
    expect(policy.capabilities.auto_select.status).toBe('blocked')
    expect(policy.capabilities.auto_display.status).toBe('blocked')
    expect(policy.exportDefaults.includeRawTranscript).toBe(false)
    expect(policy.exportDefaults.includeRawAudio).toBe(false)
    expect(policy.vrs217.approvedCapabilities).toEqual([])
  })

  it('points end-to-end gates at the capability policy export', () => {
    const gates = JSON.parse(readFileSync(gatesPath, 'utf8')) as {
      vrs216Export: { capabilityPolicy: string; thresholdAuthority: string }
    }
    expect(gates.vrs216Export.thresholdAuthority).toBe('vrs-216')
    expect(gates.vrs216Export.capabilityPolicy).toBe('capability-policy.v1.json')
  })

  it('evaluates harness traces into redacted causal reports without automation PASS', () => {
    const harness = runLiveScriptureHarness(buildSyntheticLiveScriptureCorpus(), {
      generatedAt: '2026-09-02T00:00:00.000Z'
    })
    const evaluation = evaluateScriptureCalibration(harness)
    expect(evaluation.thresholdAuthority).toBe('vrs-216')
    expect(evaluation.metrics.caseCount).toBeGreaterThanOrEqual(8)
    expect(evaluation.metrics.wrongLiveRate).toBe(0)
    expect(evaluation.decisions.find((row) => row.capability === 'auto_select')?.status).toBe(
      'blocked'
    )
    expect(evaluation.decisions.find((row) => row.capability === 'auto_display')?.status).toBe(
      'blocked'
    )
    expect(evaluation.causalTraces[0]?.queryTextHash).toMatch(/^[0-9a-f]+$/)
    expect(evaluation.causalTraces[0]?.causalId).toContain('causal:')
    expect(evaluation.causalTraces.some((trace) => 'queryText' in trace)).toBe(false)
  })
})
