import {
  DIARIZATION_ALLOCATION_POLICY,
  DIARIZATION_PRIVACY_POLICY,
  DIARIZATION_PROFILE_IDS,
  DIARIZATION_PROFILE_VERSION,
  SELECTED_DIARIZATION_PROFILE,
  assertPostServiceOnly,
  diarizationManualFallback,
  diarizationProfileDecision,
  isDiarizationProfileShippable
} from '../../../src/shared/speakerDiarization'

describe('SELECTED_DIARIZATION_PROFILE (VRS-275)', () => {
  it('freezes manual_baseline as the selected profile and fallback', () => {
    expect(SELECTED_DIARIZATION_PROFILE.version).toBe(DIARIZATION_PROFILE_VERSION)
    expect(SELECTED_DIARIZATION_PROFILE.selectedProfile).toBe('manual_baseline')
    expect(SELECTED_DIARIZATION_PROFILE.manualAssignmentFallback).toBe('manual_baseline')
    expect(diarizationManualFallback()).toBe('manual_baseline')
  })

  it('PASSes manual_baseline; DEFERs local stubs; leaves real_model UNAVAILABLE', () => {
    expect(diarizationProfileDecision('manual_baseline').decision).toBe('PASS')
    expect(diarizationProfileDecision('energy_vad_heuristic').decision).toBe('DEFER')
    expect(diarizationProfileDecision('agglomerative_local_stub').decision).toBe('DEFER')
    expect(diarizationProfileDecision('real_model_shipped').decision).toBe('UNAVAILABLE')
  })

  it('marks only manual_baseline as shippable', () => {
    expect(isDiarizationProfileShippable('manual_baseline')).toBe(true)
    expect(isDiarizationProfileShippable('energy_vad_heuristic')).toBe(false)
    expect(isDiarizationProfileShippable('agglomerative_local_stub')).toBe(false)
    expect(isDiarizationProfileShippable('real_model_shipped')).toBe(false)
  })

  it('records live diarization as disabled and lists post-service allocation surface', () => {
    expect(DIARIZATION_PRIVACY_POLICY.forbidAudioOffDevice).toBe(true)
    expect(DIARIZATION_PRIVACY_POLICY.forbidEmbeddingOffDevice).toBe(true)
    expect(DIARIZATION_PRIVACY_POLICY.requiresRetainedRecordingOptIn).toBe(true)
    expect(DIARIZATION_PRIVACY_POLICY.liveDiarization.allowed).toBe(false)
    expect(SELECTED_DIARIZATION_PROFILE.privacy.liveDiarization.allowed).toBe(false)
    expect([...DIARIZATION_ALLOCATION_POLICY.allowedSurfaces]).toEqual(['post_service'])
    expect(DIARIZATION_ALLOCATION_POLICY.forbidRendererOrLiveExecution).toBe(true)
    expect(DIARIZATION_ALLOCATION_POLICY.maxSpeakersPerSession).toBeGreaterThan(0)
  })

  it('assertPostServiceOnly throws on live and renderer surfaces', () => {
    expect(() => assertPostServiceOnly('post_service')).not.toThrow()
    expect(() => assertPostServiceOnly('renderer')).toThrow(/post-service only/)
    expect(() => assertPostServiceOnly('live')).toThrow(/post-service only/)
  })

  it('exposes exactly the four profile ids', () => {
    expect([...DIARIZATION_PROFILE_IDS]).toEqual([
      'manual_baseline',
      'energy_vad_heuristic',
      'agglomerative_local_stub',
      'real_model_shipped'
    ])
  })

  it('throws for an unknown profile', () => {
    // @ts-expect-error — testing runtime guard
    expect(() => diarizationProfileDecision('not_a_profile')).toThrow(/Unknown diarization profile/)
  })
})
