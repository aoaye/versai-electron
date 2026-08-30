import { stripSectionMarkers } from './lyricsParser'
import type { ProjectSlide } from '../../../shared/types'
import type {
  AvailableBox,
  DisplayOutputId,
  DisplayTemplateRegion
} from '../../../shared/displayTemplates/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import { fitGeneratedSlideGroup, paginateGeneratedContent } from '../../../shared/textMeasurement'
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
  authoritativeOutputId?: DisplayOutputId
  templateRevision?: number
  variantKey?: string
  languageTag?: string | null
}

/**
 * Build lyric slides then attach VRS-120 fit metadata and VRS-121 pagination
 * for any stanza that still overflows at the shared group scale.
 *
 * Contract: call when template region + AvailableBox + measurer are available —
 * typically after template resolution at build / content-change time. Never call
 * from the live compositor.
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
  const sourceGroupId = fit.sourceGroupId ?? `lyrics:${idPrefix}`
  const fitted = await fitGeneratedSlideGroup(slides, {
    region: fit.region,
    box: fit.box,
    measurer: fit.measurer,
    sourceGroupId,
    contentForSlide: (slide) => documentFromPlainText(slide.text ?? '')
  })

  const scale = fitted[0]?.resolvedFontScale ?? 1
  const authoritativeOutputId = fit.authoritativeOutputId ?? 'audience'
  const templateRevision = fit.templateRevision ?? 0
  const out: ProjectSlide[] = []

  for (const slide of fitted) {
    const pages = await paginateGeneratedContent({
      slide,
      content: documentFromPlainText(slide.text ?? ''),
      region: fit.region,
      box: fit.box,
      measurer: fit.measurer,
      sourceSlideId: slide.id,
      authoritativeOutputId,
      templateRevision,
      variantKey: fit.variantKey,
      languageTag: fit.languageTag,
      resolvedScale: scale,
      fitSourceGroupId: sourceGroupId
    })
    out.push(...pages)
  }

  return out
}
