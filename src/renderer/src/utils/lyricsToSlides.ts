import type { ProjectSlide } from '../../../shared/types'
import type {
  AvailableBox,
  DisplayOutputId,
  DisplayTemplateRegion,
  DisplayTemplateSplitRules
} from '../../../shared/displayTemplates/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import { fitGeneratedSlideGroup, paginateGeneratedContent } from '../../../shared/textMeasurement'
import { documentFromPlainText } from '../../../shared/slideDocuments'
import {
  attachTrackingToFinalSlides,
  buildLyricsSlidesAndTracking,
  type LyricLogicalSlideMap,
  type LyricTrackingDocument
} from '../../../shared/lyricTracking'

export interface LyricsToSlidesOptions {
  /** Variant-materialized template split rules (VRS-124). */
  splitRules?: DisplayTemplateSplitRules | null
  languageTag?: string | null
  songId?: string
  songUpdatedAt?: string | number | Date | null
  templateRevision?: number
}

export interface LyricsToSlidesResult {
  slides: ProjectSlide[]
  document: LyricTrackingDocument
  logicalSlideMaps: LyricLogicalSlideMap[]
}

/**
 * Section-aware lyric → slides plus canonical tracking document (VRS-163).
 * One parse feeds display and tracking; no second parser.
 */
export function buildLyricsToSlidesWithTracking(
  lyrics: string | null | undefined,
  idPrefix: string,
  options?: LyricsToSlidesOptions | null
): LyricsToSlidesResult {
  const songId = options?.songId ?? idPrefix
  return buildLyricsSlidesAndTracking({
    lyrics,
    idPrefix,
    songId,
    splitRules: options?.splitRules,
    languageTag: options?.languageTag,
    songUpdatedAt: options?.songUpdatedAt,
    templateRevision: options?.templateRevision
  })
}

/**
 * Section-aware lyric → slides. Markers bound sections; marker text never appears
 * in slide bodies. When `splitRules` are set, `applySplitRules` chunks each
 * section (e.g. `linesPerSlide: 2`). When rules are empty, unmarked lyrics keep
 * blank-line stanza splits; marked sections emit one slide per section.
 */
export function lyricsToSlides(
  lyrics: string | null | undefined,
  idPrefix: string,
  options?: LyricsToSlidesOptions | null
): ProjectSlide[] {
  return buildLyricsToSlidesWithTracking(lyrics, idPrefix, options).slides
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
  /** Variant-materialized split rules applied before fit + pagination. */
  splitRules?: DisplayTemplateSplitRules | null
  songId?: string
  songUpdatedAt?: string | number | Date | null
}

export interface LyricsFitResult {
  slides: ProjectSlide[]
  document: LyricTrackingDocument
}

/**
 * Build lyric slides then attach VRS-120 fit metadata and VRS-121 pagination
 * for any stanza that still overflows at the shared group scale.
 */
export async function lyricsToSlidesWithFit(
  lyrics: string | null | undefined,
  idPrefix: string,
  fit: LyricsFitOptions
): Promise<ProjectSlide[]> {
  const result = await lyricsToSlidesWithFitAndTracking(lyrics, idPrefix, fit)
  return result.slides
}

export async function lyricsToSlidesWithFitAndTracking(
  lyrics: string | null | undefined,
  idPrefix: string,
  fit: LyricsFitOptions
): Promise<LyricsFitResult> {
  const built = buildLyricsToSlidesWithTracking(lyrics, idPrefix, {
    splitRules: fit.splitRules,
    languageTag: fit.languageTag,
    songId: fit.songId ?? idPrefix,
    songUpdatedAt: fit.songUpdatedAt,
    templateRevision: fit.templateRevision
  })
  if (built.slides.length === 0) {
    return { slides: [], document: built.document }
  }
  if (fit.region.sizeMode !== 'auto-fit' && fit.region.sizeMode !== 'fixed') {
    return { slides: built.slides, document: built.document }
  }

  const sourceGroupId = fit.sourceGroupId ?? `lyrics:${idPrefix}`
  const fitted = await fitGeneratedSlideGroup(built.slides, {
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

  const document = attachTrackingToFinalSlides(
    built.document,
    built.logicalSlideMaps,
    out,
    built.document.linesById
  )

  return { slides: out, document }
}
