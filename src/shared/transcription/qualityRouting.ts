import { selectTranscriptionLanguageProfile, type SpokenLanguage } from './languagePolicy'
import { ASR_PACKS, type AsrPackId } from './modelPacks'

export const SYSTEM_PERFORMANCE_MODES = ['basic', 'standard', 'high', 'ultra'] as const
export type SystemPerformanceMode = (typeof SYSTEM_PERFORMANCE_MODES)[number]
export type LegacyPerformanceMode = 'low-power' | 'balanced' | 'quality'

export type SpokenLanguageCategory = 'english' | 'en-zh-mixed' | 'multilingual-or-other'

export interface TranscriptionTierPlan {
  tier: SystemPerformanceMode
  spokenLanguage: SpokenLanguage
  languageCategory: SpokenLanguageCategory
  primaryBackend: 'zipformer-en' | AsrPackId
  requiredPackIds: readonly AsrPackId[]
  secondPassPackId?: AsrPackId
  supportedByBundledBasic: boolean
  languageDegradedFromTier: boolean
  attributions: readonly string[]
}

export interface ResolvedTranscriptionStart {
  effectiveBackend: 'zipformer-en' | AsrPackId
  packId?: AsrPackId
  secondPassPackId?: AsrPackId
  spokenLanguage: SpokenLanguage
  degradedReason?:
    | 'missing-pack-fallback-basic'
    | 'missing-second-pass-fallback-standard'
    | 'missing-mixed-fallback-multi'
}

export const DEFAULT_SPOKEN_LANGUAGE: SpokenLanguage = { mode: 'fixed', language: 'en' }

export function normalizePerformanceMode(
  value: unknown,
  fallback: SystemPerformanceMode = 'basic'
): SystemPerformanceMode {
  if (value === 'basic' || value === 'standard' || value === 'high' || value === 'ultra') {
    return value
  }
  if (value === 'low-power') return 'basic'
  if (value === 'balanced') return 'standard'
  if (value === 'quality') return 'high'
  return fallback
}

export function isHighOrUltraPerformanceMode(mode: SystemPerformanceMode): boolean {
  return mode === 'high' || mode === 'ultra'
}

export function normalizeSpokenLanguage(value: unknown): SpokenLanguage {
  if (!value || typeof value !== 'object') return DEFAULT_SPOKEN_LANGUAGE
  const v = value as Record<string, unknown>
  if (v.mode === 'auto') return { mode: 'auto' }
  if (v.mode === 'fixed' && typeof v.language === 'string' && v.language.trim()) {
    return { mode: 'fixed', language: v.language.trim() }
  }
  if (
    v.mode === 'mixed' &&
    Array.isArray(v.languages) &&
    v.languages.every((l): l is string => typeof l === 'string' && l.trim().length > 0) &&
    v.languages.length > 0
  ) {
    return { mode: 'mixed', languages: v.languages.map((l) => l.trim()) }
  }
  return DEFAULT_SPOKEN_LANGUAGE
}

export interface LegacyAsrSettingsMigrationInput {
  performanceMode?: unknown
  liveTranscriptionBackend?: unknown
  spokenLanguage?: unknown
  asrTierMigrated?: boolean
}

export interface MigratedAsrSettings {
  performanceMode: SystemPerformanceMode
  spokenLanguage: SpokenLanguage
  asrTierMigrated: true
  didMigrate: boolean
}

export function migrateLegacyAsrSettings(
  input: LegacyAsrSettingsMigrationInput
): MigratedAsrSettings {
  if (input.asrTierMigrated === true) {
    const normalizedMode = normalizePerformanceMode(input.performanceMode, 'basic')
    const normalizedLang = normalizeSpokenLanguage(input.spokenLanguage)
    const changed =
      normalizedMode !== input.performanceMode ||
      JSON.stringify(normalizedLang) !== JSON.stringify(input.spokenLanguage)
    return {
      performanceMode: normalizedMode,
      spokenLanguage: normalizedLang,
      asrTierMigrated: true,
      didMigrate: changed
    }
  }

  const legacyBackend =
    typeof input.liveTranscriptionBackend === 'string' ? input.liveTranscriptionBackend : undefined
  let spokenLanguage: SpokenLanguage
  if (input.spokenLanguage !== undefined) {
    spokenLanguage = normalizeSpokenLanguage(input.spokenLanguage)
  } else if (legacyBackend === 'nemotron-multi') {
    spokenLanguage = { mode: 'auto' }
  } else if (legacyBackend === 'qwen-mixed') {
    spokenLanguage = { mode: 'mixed', languages: ['en', 'zh'] }
  } else {
    spokenLanguage = DEFAULT_SPOKEN_LANGUAGE
  }

  let performanceMode: SystemPerformanceMode
  if (legacyBackend === 'parakeet-tdt-en' || legacyBackend === 'qwen-mixed') {
    performanceMode = 'high'
  } else if (legacyBackend === 'nemotron-en' || legacyBackend === 'nemotron-multi') {
    performanceMode = input.performanceMode === 'quality' ? 'high' : 'standard'
  } else {
    performanceMode = normalizePerformanceMode(input.performanceMode, 'basic')
  }

  return {
    performanceMode,
    spokenLanguage,
    asrTierMigrated: true,
    didMigrate: true
  }
}

function primaryLanguageTag(tag: string): string {
  try {
    return new Intl.Locale(tag).language.toLowerCase()
  } catch {
    return tag.split(/[-_]/)[0]?.toLowerCase() || tag.toLowerCase()
  }
}

export function classifySpokenLanguage(language: SpokenLanguage): SpokenLanguageCategory {
  if (language.mode === 'fixed' && primaryLanguageTag(language.language) === 'en') {
    return 'english'
  }
  if (language.mode === 'mixed') {
    const langs = language.languages.map(primaryLanguageTag)
    if (langs.length === 2 && langs.includes('en') && langs.includes('zh')) {
      return 'en-zh-mixed'
    }
  }
  return 'multilingual-or-other'
}

function attributionsForPacks(packIds: readonly AsrPackId[]): string[] {
  const out: string[] = []
  for (const id of packIds) {
    const attr = ASR_PACKS[id].attribution
    if (attr && !out.includes(attr)) out.push(attr)
  }
  return out
}

export function resolveTranscriptionTierPlan(
  rawTier: SystemPerformanceMode,
  rawLanguage: SpokenLanguage = DEFAULT_SPOKEN_LANGUAGE
): TranscriptionTierPlan {
  const tier = normalizePerformanceMode(rawTier, 'basic')
  const spokenLanguage = normalizeSpokenLanguage(rawLanguage)
  const category = classifySpokenLanguage(spokenLanguage)

  if (category === 'english') {
    if (tier === 'basic') {
      return {
        tier,
        spokenLanguage,
        languageCategory: category,
        primaryBackend: 'zipformer-en',
        requiredPackIds: [],
        supportedByBundledBasic: true,
        languageDegradedFromTier: false,
        attributions: []
      }
    }
    if (tier === 'standard') {
      return {
        tier,
        spokenLanguage,
        languageCategory: category,
        primaryBackend: 'nemotron-en',
        requiredPackIds: ['nemotron-en'],
        supportedByBundledBasic: true,
        languageDegradedFromTier: false,
        attributions: attributionsForPacks(['nemotron-en'])
      }
    }
    if (tier === 'high') {
      return {
        tier,
        spokenLanguage,
        languageCategory: category,
        primaryBackend: 'parakeet-tdt-en',
        requiredPackIds: ['parakeet-tdt-en'],
        supportedByBundledBasic: true,
        languageDegradedFromTier: false,
        attributions: attributionsForPacks(['parakeet-tdt-en'])
      }
    }
    return {
      tier,
      spokenLanguage,
      languageCategory: category,
      primaryBackend: 'nemotron-en',
      requiredPackIds: ['nemotron-en', 'parakeet-tdt-en'],
      secondPassPackId: 'parakeet-tdt-en',
      supportedByBundledBasic: true,
      languageDegradedFromTier: false,
      attributions: attributionsForPacks(['nemotron-en', 'parakeet-tdt-en'])
    }
  }

  if (category === 'en-zh-mixed') {
    if (tier === 'basic' || tier === 'standard') {
      return {
        tier,
        spokenLanguage,
        languageCategory: category,
        primaryBackend: 'nemotron-multi',
        requiredPackIds: ['nemotron-multi'],
        supportedByBundledBasic: false,
        languageDegradedFromTier: false,
        attributions: attributionsForPacks(['nemotron-multi'])
      }
    }
    return {
      tier,
      spokenLanguage,
      languageCategory: category,
      primaryBackend: 'qwen-mixed',
      requiredPackIds: ['qwen-mixed'],
      supportedByBundledBasic: false,
      languageDegradedFromTier: tier === 'ultra',
      attributions: attributionsForPacks(['qwen-mixed'])
    }
  }

  return {
    tier,
    spokenLanguage,
    languageCategory: category,
    primaryBackend: 'nemotron-multi',
    requiredPackIds: ['nemotron-multi'],
    supportedByBundledBasic: false,
    languageDegradedFromTier: tier === 'high' || tier === 'ultra',
    attributions: attributionsForPacks(['nemotron-multi'])
  }
}

export function resolveTranscriptionStart(
  rawTier: SystemPerformanceMode,
  rawLanguage: SpokenLanguage,
  installedPackIds: ReadonlySet<AsrPackId>
): { ok: true; value: ResolvedTranscriptionStart } | { ok: false; errorMessage: string } {
  const plan = resolveTranscriptionTierPlan(rawTier, rawLanguage)

  if (plan.languageCategory === 'english') {
    if (plan.tier === 'basic') {
      return {
        ok: true,
        value: {
          effectiveBackend: 'zipformer-en',
          spokenLanguage: plan.spokenLanguage
        }
      }
    }
    if (plan.tier === 'standard') {
      if (installedPackIds.has('nemotron-en')) {
        return {
          ok: true,
          value: {
            effectiveBackend: 'nemotron-en',
            packId: 'nemotron-en',
            spokenLanguage: plan.spokenLanguage
          }
        }
      }
      return {
        ok: true,
        value: {
          effectiveBackend: 'zipformer-en',
          spokenLanguage: plan.spokenLanguage,
          degradedReason: 'missing-pack-fallback-basic'
        }
      }
    }
    if (plan.tier === 'high') {
      if (installedPackIds.has('parakeet-tdt-en')) {
        return {
          ok: true,
          value: {
            effectiveBackend: 'parakeet-tdt-en',
            packId: 'parakeet-tdt-en',
            spokenLanguage: plan.spokenLanguage
          }
        }
      }
      return {
        ok: true,
        value: {
          effectiveBackend: 'zipformer-en',
          spokenLanguage: plan.spokenLanguage,
          degradedReason: 'missing-pack-fallback-basic'
        }
      }
    }
    const hasNemotron = installedPackIds.has('nemotron-en')
    const hasParakeet = installedPackIds.has('parakeet-tdt-en')
    if (hasNemotron && hasParakeet) {
      return {
        ok: true,
        value: {
          effectiveBackend: 'nemotron-en',
          packId: 'nemotron-en',
          secondPassPackId: 'parakeet-tdt-en',
          spokenLanguage: plan.spokenLanguage
        }
      }
    }
    if (hasNemotron) {
      return {
        ok: true,
        value: {
          effectiveBackend: 'nemotron-en',
          packId: 'nemotron-en',
          spokenLanguage: plan.spokenLanguage,
          degradedReason: 'missing-second-pass-fallback-standard'
        }
      }
    }
    if (hasParakeet) {
      return {
        ok: true,
        value: {
          effectiveBackend: 'parakeet-tdt-en',
          packId: 'parakeet-tdt-en',
          spokenLanguage: plan.spokenLanguage,
          degradedReason: 'missing-second-pass-fallback-standard'
        }
      }
    }
    return {
      ok: true,
      value: {
        effectiveBackend: 'zipformer-en',
        spokenLanguage: plan.spokenLanguage,
        degradedReason: 'missing-pack-fallback-basic'
      }
    }
  }

  // Non-English or En+Zh mixed speech
  if (plan.tier === 'basic') {
    return {
      ok: false,
      errorMessage:
        'Built-in Basic mode supports English only. Select Standard or higher in Settings → Audio.'
    }
  }

  const targetPackId = plan.primaryBackend as AsrPackId
  if (installedPackIds.has(targetPackId)) {
    const selection = selectTranscriptionLanguageProfile(plan.spokenLanguage, [
      ASR_PACKS[targetPackId].capability
    ])
    if (!selection.ok) {
      return {
        ok: false,
        errorMessage:
          selection.reason === 'invalid-language'
            ? 'Invalid spoken language for transcription'
            : 'Selected spoken language is not supported for live transcription'
      }
    }
    return {
      ok: true,
      value: {
        effectiveBackend: targetPackId,
        packId: targetPackId,
        spokenLanguage: selection.spokenLanguage
      }
    }
  }

  if (
    plan.languageCategory === 'en-zh-mixed' &&
    targetPackId === 'qwen-mixed' &&
    installedPackIds.has('nemotron-multi')
  ) {
    return {
      ok: true,
      value: {
        effectiveBackend: 'nemotron-multi',
        packId: 'nemotron-multi',
        spokenLanguage: plan.spokenLanguage,
        degradedReason: 'missing-mixed-fallback-multi'
      }
    }
  }

  return {
    ok: false,
    errorMessage: 'Download the required speech pack in Settings → Audio before starting capture.'
  }
}
