import type {
  ProjectSlide,
  ScriptureArrangement,
  ScriptureSlideBlock,
  ScriptureSlideContent,
  ScriptureVerseInfo
} from '../../../shared/types'
import type { AlignedSecondarySlide } from '../../../shared/scriptureAlignment'

export interface BuildScriptureSlidesOptions {
  layout: 'per-verse' | 'continuous'
  translationLabel: string
  rangeStart: number
  rangeEnd: number
  /** Composed citation (VRS-104). Falls back to a contiguous range label. */
  referenceLabel?: string
  /** @deprecated Prefer `alignedSecondaries` from the VRS-110 alignment pipeline. */
  secondaryVerses?: ScriptureVerseInfo[]
  /** Canonical-aligned secondary blocks (one per primary verse). */
  alignedSecondaries?: AlignedSecondarySlide[]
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
  arrangement: ScriptureArrangement,
  secondaryStatus?: AlignedSecondarySlide['status']
): ScriptureSlideContent {
  // Always attach structured primary so compositor can split reference/body regions
  // (single-translation used to return undefined and dump citation+text into body).
  if (!secondary) {
    return {
      arrangement,
      primary,
      ...(secondaryStatus && secondaryStatus !== 'aligned' ? { secondaryStatus } : {})
    }
  }
  return {
    arrangement,
    primary,
    secondary,
    ...(secondaryStatus && secondaryStatus !== 'aligned' ? { secondaryStatus } : {})
  }
}

function attachScriptureSlide(slide: ProjectSlide, scripture: ScriptureSlideContent): ProjectSlide {
  return {
    ...slide,
    contentKind: 'scripture',
    scripture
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
  const alignedSecondaries = options.alignedSecondaries
  const secondaryVerses = options.secondaryVerses
  const secondaryLabel =
    options.secondaryTranslationLabel ??
    alignedSecondaries?.[0]?.block?.label ??
    secondaryVerses?.[0]?.translationId ??
    ''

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

    const secondaryCombined = alignedSecondaries?.length
      ? verses
          .map((v, index) => {
            const block = alignedSecondaries[index]?.block
            return block ? `[${v.verse}] ${block.text}` : null
          })
          .filter((part): part is string => part != null)
          .join(' ')
      : secondaryVerses?.length
        ? secondaryVerses.map((v) => `[${v.verse}] ${v.text}`).join(' ')
        : undefined

    const firstAligned = alignedSecondaries?.find((row) => row.block)
    const secondary =
      firstAligned?.block && secondaryCombined
        ? { ...firstAligned.block, text: secondaryCombined, reference: rangeText }
        : secondaryVerses?.[0] && secondaryCombined
          ? verseBlock(secondaryVerses[0], secondaryLabel, rangeText)
          : undefined
    if (secondary && secondaryCombined) {
      secondary.text = secondaryCombined
    }

    const degradedStatus = alignedSecondaries?.find((row) => row.status !== 'aligned')?.status

    const scripture = buildDualContent(primary, secondary, arrangement, degradedStatus)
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
    const aligned = alignedSecondaries?.[index]
    const secondaryVerse = aligned?.block ? undefined : secondaryVerses?.[index]
    const primary = verseBlock(verse, verse.translationId)
    const secondary = aligned?.block
      ? aligned.block
      : secondaryVerse
        ? verseBlock(secondaryVerse, secondaryLabel || secondaryVerse.translationId)
        : undefined
    const secondaryStatus = aligned?.status
    const scripture = buildDualContent(primary, secondary, arrangement, secondaryStatus)
    return attachScriptureSlide(
      {
        id: perVerseScriptureSlideId(verse),
        text: perVerseLegacyText(verse)
      },
      scripture
    )
  })
}
