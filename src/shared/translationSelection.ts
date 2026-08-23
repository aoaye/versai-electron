import type { TranslationDisplayMode } from './types'

export interface TranslationSelection {
  primaryTranslationId: string | null
  secondaryTranslationId: string | null
}

export type TranslationLabelFormat = 'id' | 'name'

export function resolveTranslationSelection(
  installedIds: readonly string[],
  stored: TranslationSelection
): TranslationSelection {
  const installed = new Set(installedIds)
  let primary = stored.primaryTranslationId
  let secondary = stored.secondaryTranslationId

  if (primary && !installed.has(primary)) primary = null
  if (secondary && !installed.has(secondary)) secondary = null
  if (secondary && primary && secondary === primary) secondary = null

  if (!primary) {
    const sorted = [...installedIds].sort((a, b) => a.localeCompare(b))
    primary = sorted[0] ?? null
  }

  if (secondary && primary && secondary === primary) secondary = null

  return { primaryTranslationId: primary, secondaryTranslationId: secondary }
}

export function formatTranslationLabel(
  translation: { id: string; name: string } | undefined | null,
  format: TranslationLabelFormat
): string {
  if (!translation) return ''
  return format === 'name' ? translation.name : translation.id
}

export function readTranslationLabelFormat(settings: {
  translationLabelFormat?: TranslationLabelFormat
  bibleVersionDisplay?: TranslationLabelFormat
}): TranslationLabelFormat {
  return settings.translationLabelFormat ?? settings.bibleVersionDisplay ?? 'id'
}

export function resolveTranslationDisplay(
  profileMode: TranslationDisplayMode | undefined,
  hasSecondary: boolean
): TranslationDisplayMode {
  const mode = profileMode ?? 'primary'
  if (!hasSecondary && (mode === 'secondary' || mode === 'both')) {
    return 'primary'
  }
  return mode
}

/** True when dual preview/search should load secondary verse text (VRS-117). */
export function shouldFetchSecondaryVerses(
  secondaryTranslationId: string | null | undefined,
  outputs: { translationDisplay?: TranslationDisplayMode }[] | undefined
): boolean {
  if (!secondaryTranslationId) return false
  if (!outputs?.length) return true
  return outputs.some(
    (profile) => profile.translationDisplay === 'secondary' || profile.translationDisplay === 'both'
  )
}
