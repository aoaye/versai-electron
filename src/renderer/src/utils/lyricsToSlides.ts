import { parseLyricsIntoSections } from './lyricsParser'
import type { ProjectSlide } from '../../../shared/types'
import type {
  AvailableBox,
  DisplayOutputId,
  DisplayTemplateRegion,
  DisplayTemplateSplitRules
} from '../../../shared/displayTemplates/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import {
  applySplitRules,
  effectiveSplitRules,
  fitGeneratedSlideGroup,
  paginateGeneratedContent
} from '../../../shared/textMeasurement'
import { documentFromPlainText, documentPlainText } from '../../../shared/slideDocuments'

export interface LyricsToSlidesOptions {
  /** Variant-materialized template split rules (VRS-124). */
  splitRules?: DisplayTemplateSplitRules | null
  languageTag?: string | null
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
  if (!lyrics?.trim()) return []

  const rules = options?.splitRules
  const languageTag = options?.languageTag
  const hasRules = effectiveSplitRules(rules) !== null
  const sections = parseLyricsIntoSections(lyrics)
  const slides: ProjectSlide[] = []
  let index = 0

  for (const section of sections) {
    if (!section.content.trim()) continue

    let texts: string[]
    if (hasRules) {
      texts = applySplitRules(section.content, rules, {
        languageTag,
        lineMode: 'newline'
      })
        .map((doc) => documentPlainText(doc).trim())
        .filter(Boolean)
    } else if (!section.label) {
      // Unmarked lyrics + empty rules: preserve blank-line stanza split.
      texts = section.content
        .split(/\n\s*\n+/)
        .map((part) => part.trim())
        .filter(Boolean)
    } else {
      texts = [section.content.trim()]
    }

    for (const text of texts) {
      index += 1
      const slide: ProjectSlide = {
        id: `${idPrefix}-${index}`,
        text
      }
      if (section.label) {
        slide.roleContent = { body: text, section: section.label }
      }
      slides.push(slide)
    }
  }

  return slides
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
  const slides = lyricsToSlides(lyrics, idPrefix, {
    splitRules: fit.splitRules,
    languageTag: fit.languageTag
  })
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
