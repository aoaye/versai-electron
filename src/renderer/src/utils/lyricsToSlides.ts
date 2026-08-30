import { stripSectionMarkers } from './lyricsParser'
import type { ProjectSlide } from '../../../shared/types'
import type { AvailableBox, DisplayTemplateRegion } from '../../../shared/displayTemplates/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import { fitGeneratedSlideGroup } from '../../../shared/textMeasurement'
import { documentFromPlainText } from '../../../shared/slideDocuments'

/**
 * Blank-line lyric splitting used by every current song → slides call site.
 * Section markers are stripped; `[Verse]`/`[Chorus]` do not affect boundaries.
 */
export function lyricsToSlides(
  lyrics: string | null | undefined,
  idPrefix: string
): ProjectSlide[] {
  const cleanLyrics = lyrics ? stripSectionMarkers(lyrics) : ''
  const verses = cleanLyrics ? cleanLyrics.split(/\n\s*\n+/) : []
  return verses.map((verse, index) => ({
    id: `${idPrefix}-${index + 1}`,
    text: verse.trim()
  }))
}

export interface LyricsFitOptions {
  region: DisplayTemplateRegion
  box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
  measurer: TextMeasurer
  /** Defaults to `lyrics:${idPrefix}` so all pages share one resolved scale. */
  sourceGroupId?: string
}

/**
 * Build lyric slides then attach VRS-120 fit metadata (one scale per source group).
 *
 * Contract: call when template region + AvailableBox + measurer are available —
 * typically after template resolution at build / content-change time. Never call
 * from the live compositor. Does not paginate (VRS-121).
 *
 * Production song preview / agenda paths use `lyricsToSlidesWithDisplayFit`,
 * which resolves template + AvailableBox and injects `createDomTextMeasurer`.
 */
export async function lyricsToSlidesWithFit(
  lyrics: string | null | undefined,
  idPrefix: string,
  fit: LyricsFitOptions
): Promise<ProjectSlide[]> {
  const slides = lyricsToSlides(lyrics, idPrefix)
  if (slides.length === 0) return slides
  if (fit.region.sizeMode !== 'auto-fit' && fit.region.sizeMode !== 'fixed') {
    return slides
  }
  return fitGeneratedSlideGroup(slides, {
    region: fit.region,
    box: fit.box,
    measurer: fit.measurer,
    sourceGroupId: fit.sourceGroupId ?? `lyrics:${idPrefix}`,
    contentForSlide: (slide) => documentFromPlainText(slide.text ?? '')
  })
}
