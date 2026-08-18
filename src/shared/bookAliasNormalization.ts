/** Normalise a book alias for lookup (case-fold, trim, collapse whitespace). */
export function normalizeBookAlias(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Map BCP 47 / ISO language tags to the tag used in book_aliases seed rows. */
export function resolveAliasLanguageTag(languageTag: string | null | undefined): string {
  if (!languageTag) return 'en'
  const primary = languageTag.trim().split('-')[0].toLowerCase()
  if (primary === 'eng') return 'en'
  return primary
}
