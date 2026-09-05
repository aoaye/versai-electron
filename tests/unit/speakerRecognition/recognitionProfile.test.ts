import {
  SELECTED_SPEAKER_RECOGNITION_PROFILE,
  SPEAKER_RECOGNITION_ALLOCATION_POLICY,
  SPEAKER_RECOGNITION_PRIVACY_POLICY,
  SPEAKER_RECOGNITION_PROFILE_IDS,
  SPEAKER_RECOGNITION_PROFILE_VERSION,
  assertPostServiceOnly,
  isRecognitionCapabilityBlocked,
  isRecognitionProfileShippable,
  recognitionManualFallback,
  speakerRecognitionProfileDecision
} from '../../../src/shared/speakerRecognition'

describe('SELECTED_SPEAKER_RECOGNITION_PROFILE (VRS-279)', () => {
  it('freezes manual_baseline / BLOCKED / suggestion-only / manual fallback', () => {
    expect(SELECTED_SPEAKER_RECOGNITION_PROFILE.version).toBe(SPEAKER_RECOGNITION_PROFILE_VERSION)
    expect(SELECTED_SPEAKER_RECOGNITION_PROFILE.selectedProfile).toBe('manual_baseline')
    expect(SELECTED_SPEAKER_RECOGNITION_PROFILE.recognitionCapability).toBe('BLOCKED')
    expect(SELECTED_SPEAKER_RECOGNITION_PROFILE.suggestionOnly).toBe(true)
    expect(SELECTED_SPEAKER_RECOGNITION_PROFILE.manualAssignmentFallback).toBe('manual_baseline')
    expect(recognitionManualFallback()).toBe('manual_baseline')
    expect(isRecognitionCapabilityBlocked()).toBe(true)
  })

  it('PASSes manual_baseline; DEFERs stubs; leaves real_model UNAVAILABLE', () => {
    expect(speakerRecognitionProfileDecision('manual_baseline').decision).toBe('PASS')
    expect(speakerRecognitionProfileDecision('hash_embedding_stub').decision).toBe('DEFER')
    expect(speakerRecognitionProfileDecision('enrollment_agg_stub').decision).toBe('DEFER')
    expect(speakerRecognitionProfileDecision('real_model_shipped').decision).toBe('UNAVAILABLE')
  })

  it('marks only manual_baseline as shippable', () => {
    expect(isRecognitionProfileShippable('manual_baseline')).toBe(true)
    expect(isRecognitionProfileShippable('hash_embedding_stub')).toBe(false)
    expect(isRecognitionProfileShippable('enrollment_agg_stub')).toBe(false)
    expect(isRecognitionProfileShippable('real_model_shipped')).toBe(false)
  })

  it('freezes the privacy contract (audio/embedding/template + consent + live blocked)', () => {
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidAudioOffDevice).toBe(true)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidEmbeddingOffDevice).toBe(true)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidTemplateOffDevice).toBe(true)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.forbidTemplateInTelemetryOrExport).toBe(true)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.requiresVoiceEnrollmentConsent).toBe(true)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.requiresRetainedRecordingOptIn).toBe(true)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.liveRecognition.allowed).toBe(false)
    expect(SELECTED_SPEAKER_RECOGNITION_PROFILE.privacy.liveRecognition.allowed).toBe(false)
    expect(SPEAKER_RECOGNITION_PRIVACY_POLICY.manualAssignmentFallback).toBe('manual_baseline')
  })

  it('freezes the allocation contract (post_service only)', () => {
    expect([...SPEAKER_RECOGNITION_ALLOCATION_POLICY.allowedSurfaces]).toEqual(['post_service'])
    expect(SPEAKER_RECOGNITION_ALLOCATION_POLICY.forbidRendererOrLiveExecution).toBe(true)
    expect(SPEAKER_RECOGNITION_ALLOCATION_POLICY.maxEnrolledSpeakers).toBeGreaterThan(0)
    expect(SPEAKER_RECOGNITION_ALLOCATION_POLICY.maxTrialsPerRun).toBeGreaterThan(0)
  })

  it('assertPostServiceOnly throws on live and renderer surfaces', () => {
    expect(() => assertPostServiceOnly('post_service')).not.toThrow()
    expect(() => assertPostServiceOnly('renderer')).toThrow(/post-service only/)
    expect(() => assertPostServiceOnly('live')).toThrow(/post-service only/)
  })

  it('exposes exactly the four profile ids', () => {
    expect([...SPEAKER_RECOGNITION_PROFILE_IDS]).toEqual([
      'manual_baseline',
      'hash_embedding_stub',
      'enrollment_agg_stub',
      'real_model_shipped'
    ])
  })

  it('throws for an unknown profile', () => {
    // @ts-expect-error — testing runtime guard
    expect(() => speakerRecognitionProfileDecision('not_a_profile')).toThrow(
      /Unknown speaker recognition profile/
    )
  })
})
