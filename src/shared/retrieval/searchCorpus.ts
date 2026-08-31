import { DESIGNATED_PIVOT_ID } from './types'

export type SearchCorpusMode = 'automatic' | 'current' | 'selected'

export const DEFAULT_MAX_SEARCH_TRANSLATIONS = 3

export interface ResolveSearchTranslationIdsArgs {
  mode: SearchCorpusMode
  /** Operator display translation (VRS-113 primary). */
  displayTranslationId: string | null | undefined
  /** Explicit corpus when mode is `selected`. */
  selectedIds?: readonly string[] | null
  /** Installed translation ids used to filter the resolved set. */
  installedIds?: readonly string[] | null
  maxSearchTranslations?: number
  pivotId?: string
}

/**
 * Resolve the lexical search corpus (VRS-133 / design doc §36).
 * Semantic retrieval stays pivot-only; this list drives FTS only.
 */
export function resolveSearchTranslationIds(args: ResolveSearchTranslationIdsArgs): string[] {
  const max = Math.max(1, args.maxSearchTranslations ?? DEFAULT_MAX_SEARCH_TRANSLATIONS)
  const pivot = args.pivotId ?? DESIGNATED_PIVOT_ID
  const display = args.displayTranslationId?.trim() || null
  const installed = args.installedIds
    ? new Set(args.installedIds.map((id) => id.trim()).filter(Boolean))
    : null

  const allow = (id: string): boolean => {
    if (!id) return false
    if (!installed) return true
    return installed.has(id)
  }

  let raw: string[]
  switch (args.mode) {
    case 'current':
      raw = display ? [display] : []
      break
    case 'selected': {
      const selected = (args.selectedIds ?? []).map((id) => id.trim()).filter(Boolean)
      raw = selected.length > 0 ? selected : display ? [display] : []
      break
    }
    case 'automatic':
    default: {
      raw = []
      if (display) raw.push(display)
      if (pivot && pivot !== display) raw.push(pivot)
      break
    }
  }

  const out: string[] = []
  for (const id of raw) {
    if (!allow(id)) continue
    if (out.includes(id)) continue
    out.push(id)
    if (out.length >= max) break
  }

  // Last resort: pivot alone when display missing/uninstalled.
  if (out.length === 0 && allow(pivot)) out.push(pivot)
  return out
}
