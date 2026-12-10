/** Spoken language selection for one transcription session. UI and content locales are independent. */
export type SpokenLanguage =
  | { mode: 'fixed'; language: string }
  | { mode: 'auto' }
  | { mode: 'mixed'; languages: readonly string[] }

export interface TranscriptionLanguageProfile {
  id: string
  languages: readonly string[]
  autoDetect: boolean
  /** Language sets explicitly evaluated together on mixed speech. */
  mixedLanguageSets: readonly (readonly string[])[]
}

export type LanguageProfileSelection =
  | { ok: true; profileId: string; spokenLanguage: SpokenLanguage }
  | { ok: false; reason: 'invalid-language' | 'unsupported-language' }

function canonicalize(language: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(language.trim())[0]
  } catch {
    return undefined
  }
}

function supports(configured: string, advertised: string): boolean {
  if (configured === advertised) return true
  const requested = new Intl.Locale(configured)
  const supported = new Intl.Locale(advertised)
  return requested.language === supported.language && supported.baseName === supported.language
}

/** Profiles are supplied in operator or deployment preference order. Pin the result for the run. */
export function selectTranscriptionLanguageProfile(
  requested: SpokenLanguage,
  available: readonly TranscriptionLanguageProfile[]
): LanguageProfileSelection {
  if (requested.mode === 'auto') {
    const profile = available.find(({ autoDetect }) => autoDetect)
    return profile
      ? { ok: true, profileId: profile.id, spokenLanguage: requested }
      : { ok: false, reason: 'unsupported-language' }
  }

  const tags = (requested.mode === 'fixed' ? [requested.language] : requested.languages).map(
    canonicalize
  )
  if (!tags.every((tag): tag is string => tag !== undefined)) {
    return { ok: false, reason: 'invalid-language' }
  }
  if (requested.mode === 'mixed') {
    const distinct = new Set(tags.map((tag) => new Intl.Locale(tag).language))
    if (distinct.size < 2 || distinct.size !== tags.length) {
      return { ok: false, reason: 'invalid-language' }
    }
  }

  const profile = available.find((candidate) => {
    if (requested.mode === 'fixed') {
      return candidate.languages.some((language) => supports(tags[0], language))
    }
    return candidate.mixedLanguageSets.some(
      (set) =>
        set.length === tags.length &&
        tags.every((tag) => set.some((language) => supports(tag, language)))
    )
  })
  if (!profile) return { ok: false, reason: 'unsupported-language' }
  const spokenLanguage: SpokenLanguage =
    requested.mode === 'fixed'
      ? { mode: 'fixed', language: tags[0] }
      : { mode: 'mixed', languages: tags }
  return { ok: true, profileId: profile.id, spokenLanguage }
}
