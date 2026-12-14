import {
  DEFAULT_SPOKEN_LANGUAGE,
  migrateLegacyAsrSettings,
  normalizePerformanceMode,
  resolveTranscriptionStart,
  resolveTranscriptionTierPlan
} from '../../../src/shared/transcription'

describe('VRS-353 4-tier quality routing & legacy migration', () => {
  it('normalizes legacy and current performance modes safely', () => {
    expect(normalizePerformanceMode('low-power')).toBe('basic')
    expect(normalizePerformanceMode('balanced')).toBe('standard')
    expect(normalizePerformanceMode('quality')).toBe('high')
    expect(normalizePerformanceMode('basic')).toBe('basic')
    expect(normalizePerformanceMode('standard')).toBe('standard')
    expect(normalizePerformanceMode('high')).toBe('high')
    expect(normalizePerformanceMode('ultra')).toBe('ultra')
    expect(normalizePerformanceMode('unknown', 'standard')).toBe('standard')
  })

  it('migrates legacy performanceMode and liveTranscriptionBackend once and stays idempotent', () => {
    expect(
      migrateLegacyAsrSettings({
        performanceMode: 'balanced',
        liveTranscriptionBackend: 'zipformer-en'
      })
    ).toEqual({
      performanceMode: 'standard',
      spokenLanguage: DEFAULT_SPOKEN_LANGUAGE,
      asrTierMigrated: true,
      didMigrate: true
    })

    expect(
      migrateLegacyAsrSettings({
        performanceMode: 'balanced',
        liveTranscriptionBackend: 'parakeet-tdt-en'
      })
    ).toEqual({
      performanceMode: 'high',
      spokenLanguage: DEFAULT_SPOKEN_LANGUAGE,
      asrTierMigrated: true,
      didMigrate: true
    })

    expect(
      migrateLegacyAsrSettings({
        performanceMode: 'balanced',
        liveTranscriptionBackend: 'nemotron-multi'
      })
    ).toEqual({
      performanceMode: 'standard',
      spokenLanguage: { mode: 'auto' },
      asrTierMigrated: true,
      didMigrate: true
    })

    expect(
      migrateLegacyAsrSettings({
        performanceMode: 'balanced',
        liveTranscriptionBackend: 'qwen-mixed'
      })
    ).toEqual({
      performanceMode: 'high',
      spokenLanguage: { mode: 'mixed', languages: ['en', 'zh'] },
      asrTierMigrated: true,
      didMigrate: true
    })

    // Idempotent once asrTierMigrated === true
    expect(
      migrateLegacyAsrSettings({
        performanceMode: 'ultra',
        spokenLanguage: { mode: 'fixed', language: 'en-GB' },
        asrTierMigrated: true
      })
    ).toEqual({
      performanceMode: 'ultra',
      spokenLanguage: { mode: 'fixed', language: 'en-GB' },
      asrTierMigrated: true,
      didMigrate: false
    })
  })

  it('plans required packs across all 4 tiers and language categories', () => {
    expect(
      resolveTranscriptionTierPlan('basic', { mode: 'fixed', language: 'en-GB' })
    ).toMatchObject({
      primaryBackend: 'zipformer-en',
      requiredPackIds: [],
      supportedByBundledBasic: true
    })
    expect(resolveTranscriptionTierPlan('standard', DEFAULT_SPOKEN_LANGUAGE)).toMatchObject({
      primaryBackend: 'nemotron-en',
      requiredPackIds: ['nemotron-en']
    })
    expect(resolveTranscriptionTierPlan('high', DEFAULT_SPOKEN_LANGUAGE)).toMatchObject({
      primaryBackend: 'parakeet-tdt-en',
      requiredPackIds: ['parakeet-tdt-en']
    })
    expect(resolveTranscriptionTierPlan('ultra', DEFAULT_SPOKEN_LANGUAGE)).toMatchObject({
      primaryBackend: 'nemotron-en',
      requiredPackIds: ['nemotron-en', 'parakeet-tdt-en'],
      secondPassPackId: 'parakeet-tdt-en'
    })
    expect(resolveTranscriptionTierPlan('high', { mode: 'fixed', language: 'fr' })).toMatchObject({
      primaryBackend: 'nemotron-multi',
      requiredPackIds: ['nemotron-multi'],
      languageDegradedFromTier: true,
      supportedByBundledBasic: false
    })
    expect(
      resolveTranscriptionTierPlan('high', { mode: 'mixed', languages: ['en', 'zh'] })
    ).toMatchObject({
      primaryBackend: 'qwen-mixed',
      requiredPackIds: ['qwen-mixed'],
      languageDegradedFromTier: false
    })
  })

  it('resolves installed packs and degrades gracefully when optional packs are missing', () => {
    const empty = new Set<never>()
    expect(resolveTranscriptionStart('standard', DEFAULT_SPOKEN_LANGUAGE, empty)).toEqual({
      ok: true,
      value: {
        effectiveBackend: 'zipformer-en',
        spokenLanguage: DEFAULT_SPOKEN_LANGUAGE,
        degradedReason: 'missing-pack-fallback-basic'
      }
    })
    expect(resolveTranscriptionStart('high', DEFAULT_SPOKEN_LANGUAGE, empty)).toEqual({
      ok: true,
      value: {
        effectiveBackend: 'zipformer-en',
        spokenLanguage: DEFAULT_SPOKEN_LANGUAGE,
        degradedReason: 'missing-pack-fallback-basic'
      }
    })
    expect(
      resolveTranscriptionStart('ultra', DEFAULT_SPOKEN_LANGUAGE, new Set(['nemotron-en']))
    ).toEqual({
      ok: true,
      value: {
        effectiveBackend: 'nemotron-en',
        packId: 'nemotron-en',
        spokenLanguage: DEFAULT_SPOKEN_LANGUAGE,
        degradedReason: 'missing-second-pass-fallback-standard'
      }
    })
    expect(
      resolveTranscriptionStart(
        'ultra',
        DEFAULT_SPOKEN_LANGUAGE,
        new Set(['nemotron-en', 'parakeet-tdt-en'])
      )
    ).toEqual({
      ok: true,
      value: {
        effectiveBackend: 'nemotron-en',
        packId: 'nemotron-en',
        secondPassPackId: 'parakeet-tdt-en',
        spokenLanguage: DEFAULT_SPOKEN_LANGUAGE
      }
    })

    // Non-English fails closed on Basic and falls back from missing Qwen to installed nemotron-multi
    expect(resolveTranscriptionStart('basic', { mode: 'fixed', language: 'fr' }, empty)).toEqual({
      ok: false,
      errorMessage:
        'Built-in Basic mode supports English only. Select Standard or higher in Settings → Audio.'
    })
    expect(
      resolveTranscriptionStart(
        'high',
        { mode: 'mixed', languages: ['en', 'zh'] },
        new Set(['nemotron-multi'])
      )
    ).toEqual({
      ok: true,
      value: {
        effectiveBackend: 'nemotron-multi',
        packId: 'nemotron-multi',
        spokenLanguage: { mode: 'mixed', languages: ['en', 'zh'] },
        degradedReason: 'missing-mixed-fallback-multi'
      }
    })
  })
})
