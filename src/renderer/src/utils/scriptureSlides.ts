import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'

export interface BuildScriptureSlidesOptions {
  layout: 'per-verse' | 'continuous'
  translationLabel: string
  rangeStart: number
  rangeEnd: number
  /** Composed citation (VRS-104). Falls back to a contiguous range label. */
  referenceLabel?: string
}

export function perVerseScriptureSlideId(
  verse: Pick<ScriptureVerseInfo, 'translationId' | 'bookNumber' | 'chapter' | 'verse'>
): string {
  return `scripture-${verse.translationId}-${verse.bookNumber}-${verse.chapter}-${verse.verse}`
}

export function verseBoundsFromList(verses: ScriptureVerseInfo[]): {
  rangeStart: number
  rangeEnd: number
} {
  if (verses.length === 0) return { rangeStart: 1, rangeEnd: 1 }
  const nums = verses.map((verse) => verse.verse)
  return { rangeStart: Math.min(...nums), rangeEnd: Math.max(...nums) }
}

export function verseRunKey(verses: ScriptureVerseInfo[]): string {
  const nums = [...new Set(verses.map((verse) => verse.verse))].sort((a, b) => a - b)
  if (nums.length === 0) return '0-0'
  const runs: string[] = []
  let start = nums[0]
  let prev = nums[0]
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] === prev + 1) {
      prev = nums[i]
      continue
    }
    runs.push(start === prev ? String(start) : `${start}-${prev}`)
    start = nums[i]
    prev = nums[i]
  }
  runs.push(start === prev ? String(start) : `${start}-${prev}`)
  return runs.join('_')
}

export function selectionHasGaps(verses: ScriptureVerseInfo[]): boolean {
  const nums = [...new Set(verses.map((verse) => verse.verse))].sort((a, b) => a - b)
  return nums.some((n, i) => i > 0 && n !== nums[i - 1] + 1)
}

export function continuousScriptureSlideId(input: {
  translationId: string
  bookNumber: number
  chapter: number
  rangeStart: number
  rangeEnd: number
  verseKey?: string
}): string {
  const span = input.verseKey ?? `${input.rangeStart}-${input.rangeEnd}`
  return `scripture-${input.translationId}-${input.bookNumber}-${input.chapter}-${span}-continuous`
}

/**
 * Complete scripture → slides conversion.
 * Per-verse body uses `translationId`; only the continuous layout uses `translationLabel`
 * in the slide text.
 */
export function buildScriptureSlides(
  verses: ScriptureVerseInfo[],
  options: BuildScriptureSlidesOptions
): ProjectSlide[] {
  if (verses.length === 0) return []

  if (options.layout === 'continuous') {
    const first = verses[0]
    const combinedText = verses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
    const rangeText =
      options.referenceLabel ??
      (verses.length > 1
        ? `${first.bookName} ${first.chapter}:${options.rangeStart}-${options.rangeEnd}`
        : `${first.bookName} ${first.chapter}:${options.rangeStart}`)
    return [
      {
        id: continuousScriptureSlideId({
          translationId: first.translationId,
          bookNumber: first.bookNumber,
          chapter: first.chapter,
          rangeStart: options.rangeStart,
          rangeEnd: options.rangeEnd,
          verseKey: selectionHasGaps(verses) ? verseRunKey(verses) : undefined
        }),
        text: `${rangeText} (${options.translationLabel})\n\n${combinedText}`
      }
    ]
  }

  return verses.map((v) => ({
    id: perVerseScriptureSlideId(v),
    text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
  }))
}
