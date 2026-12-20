import {
  evaluateScriptureAutomationDecision,
  getScriptureAutomationSuppression,
  isAutomationEnabled,
  automationLevelAvailability,
  listApprovedScriptureAutomationCapabilities,
  resetScriptureAutomationSuppressionForTests,
  SCRIPTURE_AUTOMATION_POLICY_VERSION,
  scriptureAutomationFallbackLevel,
  tryExecuteScriptureAutomation,
  type ScriptureAutomationPolicyInput
} from '../../../src/shared/liveSuggestions/automation'
import * as scriptureCapability from '../../../src/shared/liveSuggestions/scriptureCapabilityRecord'

const healthySelect: ScriptureAutomationPolicyInput = {
  action: 'auto_select',
  policyVersion: SCRIPTURE_AUTOMATION_POLICY_VERSION,
  automationLevel: 'auto_select_scripture',
  serviceActive: true,
  outputMode: 'live',
  isFrozen: false,
  explicitCitation: true,
  origin: 'live-detection',
  candidateId: 'JHN.3.16',
  candidateVisible: true,
  candidateStale: false,
  dwellSatisfied: true,
  score: 0.9,
  semanticOutcome: 'included',
  retrievalPartialSemantic: false,
  suppressionActive: false
}

describe('scripture automation policy (VRS-217)', () => {
  afterEach(() => {
    jest.restoreAllMocks()
    resetScriptureAutomationSuppressionForTests()
  })

  it('denies auto-select and auto-display while VRS-216 has no approved capabilities', () => {
    expect(listApprovedScriptureAutomationCapabilities()).toEqual([])
    expect(evaluateScriptureAutomationDecision(healthySelect)).toEqual(
      expect.objectContaining({
        allow: false,
        reason: 'calibration_not_approved',
        kind: 'interpreted_automation'
      })
    )
    expect(
      evaluateScriptureAutomationDecision({
        ...healthySelect,
        action: 'auto_display',
        automationLevel: 'auto_display_scripture',
        previewMatchesCandidate: true
      })
    ).toEqual(
      expect.objectContaining({
        allow: false,
        reason: 'calibration_not_approved'
      })
    )
  })

  it('never invokes Preview/Take hooks while blocked', () => {
    const cuePreview = jest.fn()
    const takeLive = jest.fn()
    const decision = tryExecuteScriptureAutomation(healthySelect, { cuePreview, takeLive })
    expect(decision.allow).toBe(false)
    expect(cuePreview).not.toHaveBeenCalled()
    expect(takeLive).not.toHaveBeenCalled()
  })

  it('keeps settings levels blocked and Suggestions Only available', () => {
    expect(isAutomationEnabled('suggestions_only', 'suggestions')).toBe(true)
    expect(isAutomationEnabled('auto_select_scripture', 'auto_select_scripture')).toBe(false)
    expect(isAutomationEnabled('auto_display_scripture', 'auto_display_scripture')).toBe(false)
    expect(automationLevelAvailability('auto_select_scripture')).toBe('blocked')
    expect(automationLevelAvailability('auto_display_scripture')).toBe('blocked')
    expect(scriptureAutomationFallbackLevel()).toBe('suggestions_only')
  })
})

describe('scripture automation policy fail-closed inputs (simulated PASS)', () => {
  it.each(['manual-recall', 'memory-hint', undefined] as const)('rejects origin %s', (origin) => {
    expect(evaluateScriptureAutomationDecision({ ...healthySelect, origin }).allow).toBe(false)
  })
  beforeEach(() => {
    jest
      .spyOn(scriptureCapability, 'listApprovedScriptureAutomationCapabilities')
      .mockImplementation(() => ['auto_select', 'auto_display'])
    jest
      .spyOn(scriptureCapability, 'isScriptureCapabilityCalibratedPass')
      .mockImplementation(
        (capability) => capability === 'auto_select' || capability === 'auto_display'
      )
  })

  afterEach(() => {
    jest.restoreAllMocks()
    resetScriptureAutomationSuppressionForTests()
  })

  it('allows complete auto-select inputs after simulated PASS', () => {
    expect(evaluateScriptureAutomationDecision(healthySelect)).toEqual(
      expect.objectContaining({ allow: true, reason: 'ok', capability: 'auto_select' })
    )
  })

  it('protects all screen modes and unreferenced quotes', () => {
    for (const override of [
      { outputMode: 'clear' },
      { outputMode: 'blackout' },
      { outputMode: 'logo' },
      { isFrozen: true },
      { explicitCitation: false }
    ]) {
      expect(
        tryExecuteScriptureAutomation({
          ...healthySelect,
          action: 'auto_display',
          automationLevel: 'auto_display_scripture',
          previewMatchesCandidate: true,
          ...override
        }).allow
      ).toBe(false)
    }
  })
  it('distinguishes holds, timed taps and cancellation', () => {
    const s = getScriptureAutomationSuppression()
    s.press(0)
    expect(s.isActive(500)).toBe(true)
    s.release(600, 15)
    expect(s.isActive(601)).toBe(false)
    s.press(700)
    s.release(750, 15)
    expect(s.isActive(15749)).toBe(true)
    expect(s.isActive(15750)).toBe(false)
    s.press(16000)
    s.release(16003, 15)
    s.press(16010)
    s.release(16020, 15)
    expect(s.isActive(16021)).toBe(false)
  })
  it('requires Preview match for auto-display and uses Take hook only', () => {
    const cuePreview = jest.fn()
    const takeLive = jest.fn()
    const denied = tryExecuteScriptureAutomation(
      {
        ...healthySelect,
        action: 'auto_display',
        automationLevel: 'auto_display_scripture',
        previewMatchesCandidate: false
      },
      { cuePreview, takeLive }
    )
    expect(denied.reason).toBe('preview_mismatch')
    expect(takeLive).not.toHaveBeenCalled()

    const allowed = tryExecuteScriptureAutomation(
      {
        ...healthySelect,
        action: 'auto_display',
        automationLevel: 'auto_display_scripture',
        previewMatchesCandidate: true
      },
      { cuePreview, takeLive }
    )
    expect(allowed.allow).toBe(true)
    expect(cuePreview).not.toHaveBeenCalled()
    expect(takeLive).toHaveBeenCalledTimes(1)
  })

  it('auto-select uses cuePreview and never takeLive', () => {
    const cuePreview = jest.fn()
    const takeLive = jest.fn()
    const decision = tryExecuteScriptureAutomation(healthySelect, { cuePreview, takeLive })
    expect(decision.allow).toBe(true)
    expect(cuePreview).toHaveBeenCalledWith('JHN.3.16')
    expect(takeLive).not.toHaveBeenCalled()
  })

  it('denies stale, degraded, inactive, mismatched settings, and low score', () => {
    expect(
      evaluateScriptureAutomationDecision({ ...healthySelect, candidateStale: true }).reason
    ).toBe('candidate_stale')
    expect(
      evaluateScriptureAutomationDecision({ ...healthySelect, semanticOutcome: 'timed_out' }).reason
    ).toBe('semantic_timed_out')
    expect(
      evaluateScriptureAutomationDecision({ ...healthySelect, serviceActive: false }).reason
    ).toBe('service_inactive')
    expect(
      evaluateScriptureAutomationDecision({
        ...healthySelect,
        automationLevel: 'suggestions_only'
      }).reason
    ).toBe('settings_level_mismatch')
    expect(evaluateScriptureAutomationDecision({ ...healthySelect, score: 0.1 }).reason).toBe(
      'score_low'
    )
    expect(
      evaluateScriptureAutomationDecision({ ...healthySelect, policyVersion: 'wrong' }).reason
    ).toBe('policy_version_mismatch')
  })

  it('manual suppression cancels automation for a tested window', () => {
    const suppression = getScriptureAutomationSuppression()
    suppression.suppress(1_000)
    expect(suppression.isActive(1_500)).toBe(true)
    expect(suppression.isActive(10_000)).toBe(false)
    expect(
      evaluateScriptureAutomationDecision({
        ...healthySelect,
        suppressionActive: suppression.isActive(1_500)
      }).reason
    ).toBe('manual_suppression')
  })
})
