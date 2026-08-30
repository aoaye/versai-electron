import type {
  DisplayTemplate,
  DisplayTemplateAssignments
} from '../../../shared/displayTemplates/types'
import type { ProjectSlide } from '../../../shared/types'
import { lyricsToSlides } from './lyricsToSlides'
import {
  fitGeneratedPlainTextSlidesWithDisplayFit,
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
}

/**
 * Primary song/lyrics → slides path with VRS-120 fit metadata and VRS-121
 * pagination when a display template body region + AvailableBox can be resolved.
 *
 * Resolves the assignment-matrix **song** row (VRS-123). Falls back to bare
 * `lyricsToSlides` when template/box context is unavailable.
 */
export async function lyricsToSlidesWithDisplayFit(
  lyrics: string | null | undefined,
  idPrefix: string,
  context: LyricsDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  const base = lyricsToSlides(lyrics, idPrefix).map((slide) =>
    withGeneratedRoleContent(slide, context.roleContent)
  )
  if (base.length === 0) return base

  return fitGeneratedPlainTextSlidesWithDisplayFit(base, {
    templates: context.templates,
    assignments: context.assignments,
    defaultPresentationFont: context.defaultPresentationFont,
    contentType: 'song'
  })
}
