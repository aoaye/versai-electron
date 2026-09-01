/**
 * Slide deck document helpers (VRS-200).
 */

import type { SlideInfo } from '../../../shared/types'

export type SlideDeckSessionMode = 'native-editable' | 'imported-readonly' | 'pdf-readonly'

export function getSlideDeckImportType(deck: SlideInfo | null): string {
  if (!deck?.content) return ''
  try {
    const data = JSON.parse(deck.content) as { importType?: string }
    return typeof data.importType === 'string' ? data.importType : ''
  } catch {
    return ''
  }
}

export function isImportedSlideDeck(deck: SlideInfo | null): boolean {
  if (!deck?.content) return false
  try {
    const data = JSON.parse(deck.content) as { type?: string; importType?: string }
    return (
      data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      (data.type === 'powerpoint' || Boolean(data.importType))
    )
  } catch {
    return false
  }
}

export function isPdfSlideDeck(deck: SlideInfo | null): boolean {
  return getSlideDeckImportType(deck) === 'pdf'
}

export function isNativeEditableSlideDeck(deck: SlideInfo | null): boolean {
  if (!deck) return false
  return !isImportedSlideDeck(deck)
}

export function slideDeckSessionMode(deck: SlideInfo): SlideDeckSessionMode {
  if (isPdfSlideDeck(deck)) return 'pdf-readonly'
  if (isImportedSlideDeck(deck)) return 'imported-readonly'
  return 'native-editable'
}
