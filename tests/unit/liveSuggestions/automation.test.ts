import {
  isAutomationEnabled,
  automationLevelAvailability,
  automationLevelStatusSuffix
} from '../../../src/shared/liveSuggestions/automation'
import {
  evaluateLyricAutomationDecision,
  tryExecuteLyricAutomation,
  LYRIC_AUTOMATION_CALIBRATION
} from '../../../src/shared/lyricTracking/automation'
import * as capabilityRecord from '../../../src/shared/lyricTracking/automation/capabilityRecord'

describe('automation level gate (VRS-147 / VRS-171)', () => {
  it('defaults to suggestions only', () => {
    expect(isAutomationEnabled(undefined, 'suggestions')).toBe(true)
    expect(isAutomationEnabled('suggestions_only', 'suggestions')).toBe(true)
  })

  it('keeps Suggestions Only available without treating it as calibrated', () => {
    expect(capabilityRecord.lyricCapabilityCalibration('suggestions_only').status).toBe(
      'available_unvalidated'
    )
    expect(capabilityRecord.isLyricCapabilityCalibratedPass('suggestions_only')).toBe(false)
    expect(automationLevelAvailability('suggestions_only')).toBe('available')
  })

  it('blocks higher automation capabilities while calibration is blocked', () => {
    expect(isAutomationEnabled('auto_display_scripture', 'auto_display_scripture')).toBe(false)
    expect(isAutomationEnabled('fully_automatic', 'fully_automatic')).toBe(false)
    expect(isAutomationEnabled('auto_select_slides', 'auto_select_slides')).toBe(false)
    expect(isAutomationEnabled('auto_display_lyrics', 'auto_display_lyrics')).toBe(false)
  })

  it('exposes blocked vs roadmap availability for settings copy', () => {
    expect(automationLevelAvailability('suggestions_only')).toBe('available')
    expect(automationLevelAvailability('auto_select_slides')).toBe('blocked')
    expect(automationLevelAvailability('auto_display_lyrics')).toBe('blocked')
    expect(automationLevelAvailability('auto_display_scripture')).toBe('blocked')
    expect(automationLevelAvailability('auto_select_scripture')).toBe('blocked')
    expect(automationLevelAvailability('fully_automatic')).toBe('blocked')
    expect(automationLevelStatusSuffix('auto_select_slides')).toMatch(/calibration blocked/)
    expect(automationLevelStatusSuffix('auto_display_scripture')).toMatch(/calibration blocked/)
    expect(automationLevelStatusSuffix('auto_select_scripture')).toMatch(/calibration blocked/)
  })
})

describe('lyric automation policy (VRS-171)', () => {
  const healthyTracking = {
    trackerId: LYRIC_AUTOMATION_CALIBRATION.trackerId,
    policyVersion: LYRIC_AUTOMATION_CALIBRATION.policyVersion,
    health: 'ACTIVE',
    mode: 'TRACKING' as const,
    confidence: 0.95,
    suggestedSlideId: 'slide-1',
    mappedSlideId: 'slide-1',
    songMatchesLive: true,
    suppressionActive: false,
    dwellSatisfied: true
  }

  it('denies auto-select and auto-display while calibration is blocked', () => {
    expect(evaluateLyricAutomationDecision({ ...healthyTracking, action: 'auto_select' })).toEqual(
      expect.objectContaining({ allow: false, reason: 'calibration_not_approved' })
    )
    expect(evaluateLyricAutomationDecision({ ...healthyTracking, action: 'auto_display' })).toEqual(
      expect.objectContaining({ allow: false, reason: 'calibration_not_approved' })
    )
  })

  it('never invokes presentation hooks when blocked', () => {
    const cuePreview = jest.fn()
    const takeLive = jest.fn()
    const decision = tryExecuteLyricAutomation(
      { ...healthyTracking, action: 'auto_select' },
      { cuePreview, takeLive }
    )
    expect(decision.allow).toBe(false)
    expect(cuePreview).not.toHaveBeenCalled()
    expect(takeLive).not.toHaveBeenCalled()
  })

  it('denies malformed higher settings even if hooks are present', () => {
    expect(isAutomationEnabled('auto_select_slides', 'suggestions')).toBe(false)
    expect(isAutomationEnabled('fully_automatic', 'auto_display_lyrics')).toBe(false)
  })
})

describe('lyric automation policy fail-closed inputs (simulated PASS)', () => {
  const healthyTracking = {
    trackerId: LYRIC_AUTOMATION_CALIBRATION.trackerId,
    policyVersion: LYRIC_AUTOMATION_CALIBRATION.policyVersion,
    health: 'ACTIVE',
    mode: 'TRACKING' as const,
    confidence: 0.95,
    suggestedSlideId: 'slide-1',
    mappedSlideId: 'slide-1',
    songMatchesLive: true,
    suppressionActive: false,
    dwellSatisfied: true
  }

  beforeEach(() => {
    jest
      .spyOn(capabilityRecord, 'listApprovedLyricAutomationCapabilities')
      .mockImplementation(() => ['auto_select_slides'])
    jest
      .spyOn(capabilityRecord, 'isLyricCapabilityCalibratedPass')
      .mockImplementation((capability) => capability === 'auto_select_slides')
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('allows complete TRACKING inputs after simulated PASS', () => {
    expect(evaluateLyricAutomationDecision({ ...healthyTracking, action: 'auto_select' })).toEqual(
      expect.objectContaining({ allow: true, reason: 'ok' })
    )
  })

  it('denies missing trackerId, policyVersion, health, confidence, dwell, and song match', () => {
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        trackerId: null
      }).reason
    ).toBe('tracker_id_missing')
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        policyVersion: null
      }).reason
    ).toBe('policy_version_missing')
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        health: null
      }).reason
    ).toBe('health_null')
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        confidence: null
      }).reason
    ).toBe('confidence_missing')
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        dwellSatisfied: undefined
      }).reason
    ).toBe('dwell_unsatisfied')
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        songMatchesLive: undefined
      }).reason
    ).toBe('song_mismatch')
  })

  it('denies non-TRACKING and suppressed states', () => {
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        mode: 'INSTRUMENTAL'
      }).reason
    ).toBe('mode_INSTRUMENTAL')
    expect(
      evaluateLyricAutomationDecision({
        ...healthyTracking,
        action: 'auto_select',
        suppressionActive: true
      }).reason
    ).toBe('manual_suppression')
  })
})
it.each(['auto_select_scripture', 'auto_display_scripture'] as const)(
  'keeps suggestions available for legacy %s without granting automatic presentation',
  (level) => {
    expect(isAutomationEnabled(level, 'suggestions')).toBe(true)
    expect(isAutomationEnabled(level, level)).toBe(false)
  }
)
