import type {
  DisplayTemplate,
  DisplayTemplateAssignments
} from '../../../shared/displayTemplates/types'
import type { ProjectSlide } from '../../../shared/types'
import { lyricsToSlides } from './lyricsToSlides'
import {
  fitGeneratedPlainTextSlidesWithDisplayFit,
  resolveGeneratedSplitRules,
  withGeneratedRoleContent,
  type GeneratedRoleContentOptions
} from './generatedPlainTextSlidesWithDisplayFit'
import type { PresentationFontId } from './outputBranding'

export interface LyricsDisplayFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  /** Matches compositor `defaultPresentationFont` when regions omit fontFamily. */
  defaultPresentationFont?: PresentationFontId | string
  /** Optional semantic roles when producers have title/section/caption text. */
  roleContent?: GeneratedRoleContentOptions
  languageTag?: string | null
}

/**
 * Primary song/lyrics → slides path with VRS-120 fit metadata and VRS-121
 * pagination when a display template body region + AvailableBox can be resolved.
 *
 * Resolves the assignment-matrix **song** row (VRS-123). Falls back to bare
 * `lyricsToSlides` when template/box context is unavailable. Split rules come
 * from the variant-materialized template (VRS-124).
 */
export async function lyricsToSlidesWithDisplayFit(
  lyrics: string | null | undefined,
  idPrefix: string,
  context: LyricsDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  const splitRules = resolveGeneratedSplitRules({
    templates: context.templates,
    assignments: context.assignments,
    contentType: 'song'
  })
  const base = lyricsToSlides(lyrics, idPrefix, {
    splitRules,
    languageTag: context.languageTag
  }).map((slide) => withGeneratedRoleContent(slide, context.roleContent))
  if (base.length === 0) return base

  return fitGeneratedPlainTextSlidesWithDisplayFit(base, {
    templates: context.templates,
    assignments: context.assignments,
    defaultPresentationFont: context.defaultPresentationFont,
    contentType: 'song'
  })
}
