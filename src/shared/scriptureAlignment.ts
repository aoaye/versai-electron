import type { ProjectSlide, ScriptureSlideBlock } from './types'

/** How a primary verse pairs with secondary translation text. */
export type SecondaryVerseStatus = 'aligned' | 'merged' | 'split' | 'omitted' | 'missing'

export interface AlignedSecondarySlide {
  status: SecondaryVerseStatus
  /** Present when secondary text should render for this verse. */
  block?: ScriptureSlideBlock
}

export function isDegradedSecondaryStatus(status: SecondaryVerseStatus): boolean {
  return status !== 'aligned'
}

export function slidesHaveDegradedAlignment(slides: readonly ProjectSlide[]): boolean {
  return slides.some(
    (slide) =>
      slide.scripture?.secondaryStatus != null &&
      isDegradedSecondaryStatus(slide.scripture.secondaryStatus)
  )
}

export function findDegradedSecondaryStatus(
  slides: readonly ProjectSlide[]
): SecondaryVerseStatus | null {
  for (const slide of slides) {
    const status = slide.scripture?.secondaryStatus
    if (status && isDegradedSecondaryStatus(status)) {
      return status
    }
  }
  return null
}

export function secondaryStatusFromResolutionKind(
  kind: 'ONE_TO_ONE' | 'OFFSET' | 'OMITTED' | 'MERGED' | 'SPLIT' | null | undefined
): SecondaryVerseStatus {
  if (kind == null) return 'missing'
  if (kind === 'OMITTED') return 'omitted'
  if (kind === 'MERGED') return 'merged'
  if (kind === 'SPLIT') return 'split'
  return 'aligned'
}
