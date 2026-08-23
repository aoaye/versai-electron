import type {
  ProjectSlide,
  ScriptureArrangement,
  ScriptureSlideBlock,
  ScriptureSlideContent,
  ScriptureVerseInfo
} from '../../../shared/types'

export interface BuildScriptureSlidesOptions {
  layout: 'per-verse' | 'continuous'
  translationLabel: string
  rangeStart: number
  rangeEnd: number
  /** Composed citation (VRS-104). Falls back to a contiguous range label. */
  referenceLabel?: string
  secondaryVerses?: ScriptureVerseInfo[]
  secondaryTranslationLabel?: string
  arrangement?: ScriptureArrangement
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

function perVerseReference(verse: ScriptureVerseInfo): string {
  return `${verse.bookName} ${verse.chapter}:${verse.verse}`
}

function perVerseLegacyText(verse: ScriptureVerseInfo): string {
  return `${perVerseReference(verse)} (${verse.translationId})\n\n${verse.text}`
}

function verseBlock(
  verse: ScriptureVerseInfo,
  label: string,
  reference?: string
): ScriptureSlideBlock {
  return {
    label,
    reference: reference ?? perVerseReference(verse),
    text: verse.text
  }
}

function buildDualContent(
  primary: ScriptureSlideBlock,
  secondary: ScriptureSlideBlock | undefined,
  arrangement: ScriptureArrangement
): ScriptureSlideContent | undefined {
  if (!secondary) return undefined
  return { arrangement, primary, secondary }
}

function attachScriptureSlide(
  slide: ProjectSlide,
  scripture?: ScriptureSlideContent
): ProjectSlide {
  return {
    ...slide,
    contentKind: 'scripture',
    ...(scripture ? { scripture } : {})
  }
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

  const arrangement = options.arrangement ?? 'stacked'
  const secondaryVerses = options.secondaryVerses
  const secondaryLabel =
    options.secondaryTranslationLabel ?? secondaryVerses?.[0]?.translationId ?? ''

  if (options.layout === 'continuous') {
    const first = verses[0]
    const combinedText = verses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
    const rangeText =
      options.referenceLabel ??
      (verses.length > 1
        ? `${first.bookName} ${first.chapter}:${options.rangeStart}-${options.rangeEnd}`
        : `${first.bookName} ${first.chapter}:${options.rangeStart}`)
    const primary = verseBlock(first, options.translationLabel, rangeText)
    primary.text = combinedText

    const secondaryCombined = secondaryVerses?.length
      ? secondaryVerses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
      : undefined
    const secondary =
      secondaryVerses?.[0] && secondaryCombined
        ? verseBlock(secondaryVerses[0], secondaryLabel, rangeText)
        : undefined
    if (secondary && secondaryCombined) {
      secondary.text = secondaryCombined
    }

    const scripture = buildDualContent(primary, secondary, arrangement)
    return [
      attachScriptureSlide(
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
        },
        scripture
      )
    ]
  }

  return verses.map((verse, index) => {
    const secondaryVerse = secondaryVerses?.[index]
    const primary = verseBlock(verse, verse.translationId)
    const secondary = secondaryVerse
      ? verseBlock(secondaryVerse, secondaryLabel || secondaryVerse.translationId)
      : undefined
    const scripture = buildDualContent(primary, secondary, arrangement)
    return attachScriptureSlide(
      {
        id: perVerseScriptureSlideId(verse),
        text: perVerseLegacyText(verse)
      },
      scripture
    )
  })
}
