import type { ProjectSlide, ScriptureVerseInfo } from '../../../shared/types'

export interface BuildScriptureSlidesOptions {
  layout: 'per-verse' | 'continuous'
  versionSuffix: string
  rangeStart: number
  rangeEnd: number
}

export function perVerseScriptureSlideId(
  verse: Pick<ScriptureVerseInfo, 'translationId' | 'bookNumber' | 'chapter' | 'verse'>
): string {
  return `scripture-${verse.translationId}-${verse.bookNumber}-${verse.chapter}-${verse.verse}`
}

export function continuousScriptureSlideId(input: {
  translationId: string
  bookNumber: number
  chapter: number
  rangeStart: number
  rangeEnd: number
}): string {
  return `scripture-${input.translationId}-${input.bookNumber}-${input.chapter}-${input.rangeStart}-${input.rangeEnd}-continuous`
}

/**
 * Complete scripture → slides conversion.
 * Per-verse body uses `translationId`; only the continuous layout uses `versionSuffix`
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
      verses.length > 1
        ? `${first.bookName} ${first.chapter}:${options.rangeStart}-${options.rangeEnd}`
        : `${first.bookName} ${first.chapter}:${options.rangeStart}`
    return [
      {
        id: continuousScriptureSlideId({
          translationId: first.translationId,
          bookNumber: first.bookNumber,
          chapter: first.chapter,
          rangeStart: options.rangeStart,
          rangeEnd: options.rangeEnd
        }),
        text: `${rangeText} (${options.versionSuffix})\n\n${combinedText}`
      }
    ]
  }

  return verses.map((v) => ({
    id: perVerseScriptureSlideId(v),
    text: `${v.bookName} ${v.chapter}:${v.verse} (${v.translationId})\n\n${v.text}`
  }))
}
