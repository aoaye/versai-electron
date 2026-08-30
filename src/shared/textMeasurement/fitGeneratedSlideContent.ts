import type { AvailableBox, DisplayTemplateRegion } from '../displayTemplates/types'
import type { DocumentPosition } from '../slideDocuments/richText/positions'
import { documentFromPlainText } from '../slideDocuments/richText/ops'
import type { RichTextDocument } from '../slideDocuments/types'
import { fitOrDetectOverflow } from './fitOrDetectOverflow'
import type { FitOrDetectOverflowResult, TextMeasurer } from './types'

/**
 * Minimal generated-slide fields required for VRS-120 fit metadata.
 * Avoids importing ProjectSlide from types.ts (cycle with shared barrels).
 */
export interface GeneratedFitSlideBase {
  text?: string
  richText?: RichTextDocument
  resolvedFontScale?: number
  fitOverflows?: boolean
  fitOverflowPosition?: DocumentPosition
  fitSourceGroupId?: string
}

/**
 * Contract for attaching VRS-120 fit metadata to a generated slide.
 *
 * Call when template region + AvailableBox + injectable measurer are available
 * (build time or content/template/box change) — never from the live compositor.
 * Does not paginate (VRS-121) and does not mutate template preferred/min sizes.
 */
export interface FitGeneratedSlideContentInput<
  T extends GeneratedFitSlideBase = GeneratedFitSlideBase
> {
  slide: T
  /** Structured content to measure; defaults to slide.richText or plain slide.text. */
  content?: RichTextDocument
  /**
   * Sibling page contents in the same source group. When provided, one shared
   * resolvedScale is computed (most constrained wins) and stamped on this slide.
   */
  groupContents?: RichTextDocument[]
  region: DisplayTemplateRegion
  box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
  measurer: TextMeasurer
  /** Shared across all pages from one generated cue/source (VRS-121). */
  sourceGroupId?: string
}

export interface FitGeneratedSlideContentResult<
  T extends GeneratedFitSlideBase = GeneratedFitSlideBase
> {
  slide: T
  fit: FitOrDetectOverflowResult
}

function resolveContent(
  slide: GeneratedFitSlideBase,
  content?: RichTextDocument
): RichTextDocument {
  if (content) return content
  if (slide.richText && slide.richText.blocks.length > 0) return slide.richText
  return documentFromPlainText(slide.text ?? '')
}

/**
 * Run fitOrDetectOverflow and attach minimal metadata VRS-121 can consume.
 */
export async function fitGeneratedSlideContent<T extends GeneratedFitSlideBase>(
  input: FitGeneratedSlideContentInput<T>
): Promise<FitGeneratedSlideContentResult<T>> {
  const primary = resolveContent(input.slide, input.content)
  const groupDocs =
    input.groupContents && input.groupContents.length > 0 ? input.groupContents : [primary]

  const fit = await fitOrDetectOverflow({
    content: groupDocs,
    region: input.region,
    box: input.box,
    measurer: input.measurer,
    sourceGroupId: input.sourceGroupId
  })

  const slide: T = {
    ...input.slide,
    resolvedFontScale: fit.resolvedScale,
    fitOverflows: !fit.fits,
    ...(input.sourceGroupId || fit.sourceGroupId
      ? { fitSourceGroupId: input.sourceGroupId ?? fit.sourceGroupId }
      : {})
  }

  if (fit.fits) {
    delete slide.fitOverflowPosition
    slide.fitOverflows = false
  } else if (fit.overflowPosition) {
    slide.fitOverflowPosition = fit.overflowPosition
  }

  return { slide, fit }
}

/**
 * Apply one shared group scale to every slide in a generated set.
 */
export async function fitGeneratedSlideGroup<T extends GeneratedFitSlideBase>(
  slides: T[],
  options: {
    region: DisplayTemplateRegion
    box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
    measurer: TextMeasurer
    sourceGroupId: string
    contentForSlide?: (slide: T) => RichTextDocument
  }
): Promise<T[]> {
  if (slides.length === 0) return []
  const contents = slides.map((slide) =>
    options.contentForSlide ? options.contentForSlide(slide) : resolveContent(slide)
  )
  const first = await fitGeneratedSlideContent({
    slide: slides[0]!,
    content: contents[0],
    groupContents: contents,
    region: options.region,
    box: options.box,
    measurer: options.measurer,
    sourceGroupId: options.sourceGroupId
  })
  const scale = first.fit.resolvedScale
  const overflows = !first.fit.fits
  return slides.map((slide, index) => {
    const next: T = {
      ...slide,
      resolvedFontScale: scale,
      fitOverflows: overflows,
      fitSourceGroupId: options.sourceGroupId
    }
    if (index === 0 && first.fit.overflowPosition) {
      next.fitOverflowPosition = first.fit.overflowPosition
    } else {
      delete next.fitOverflowPosition
    }
    return next
  })
}
