/**
 * Normalize lyric text for transcript matching (VRS-165). Display text is preserved separately.
 */
export function normalizeLyricMatchingText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
