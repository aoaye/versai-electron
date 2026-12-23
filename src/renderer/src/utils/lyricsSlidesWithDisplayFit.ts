import { buildProjectionSlidesFromStructure } from '../../../shared/songModel/projectionSlides'
import { toLyricTrackingDocument } from '../../../shared/songModel/toLyricTrackingDocument'
import type {
  DisplayTemplate,
  DisplayTemplateAssignments
} from '../../../shared/displayTemplates/types'
import type { ProjectSlide } from '../../../shared/types'
import type { LyricTrackingDocument } from '../../../shared/lyricTracking'
import { buildLyricsToSlidesWithTracking } from './lyricsToSlides'
import {
  fitGeneratedPlainTextSlidesWithDisplayFit,
  resolveGeneratedSplitRules,
  withGeneratedRoleContent,
  type GeneratedRoleContentOptions
} from './generatedPlainTextSlidesWithDisplayFit'
import { attachTrackingToFinalSlides } from '../../../shared/lyricTracking'
import type { PresentationFontId } from './outputBranding'

export interface LyricsDisplayFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  /** Matches compositor `defaultPresentationFont` when regions omit fontFamily. */
  defaultPresentationFont?: PresentationFontId | string
  /** Optional semantic roles when producers have title/section/caption text. */
  roleContent?: GeneratedRoleContentOptions
  languageTag?: string | null
  songId?: string
  versionId?: string | null
  songUpdatedAt?: string | number | Date | null
}

export interface LyricsDisplayFitResult {
  slides: ProjectSlide[]
  document: LyricTrackingDocument
}

/**
 * Primary song/lyrics → slides path with VRS-120 fit metadata and VRS-121
 * pagination when a display template body region + AvailableBox can be resolved.
 */
export async function lyricsToSlidesWithDisplayFitAndTracking(
  lyrics: string | null | undefined,
  idPrefix: string,
  context: LyricsDisplayFitContext = {}
): Promise<LyricsDisplayFitResult> {
  if (context.songId && typeof window !== 'undefined' && window.api?.songs?.getStructure) {
    const response = await window.api.songs
      .getStructure(
        context.songId,
        context.versionId ? { versionId: context.versionId } : undefined
      )
      .catch(() => null)
    const structure = response?.success && response.data
    const authored = structure && buildProjectionSlidesFromStructure(structure, idPrefix)
    if (structure && authored) {
      const document = toLyricTrackingDocument({ structure, songId: context.songId, idPrefix })
      const slides = await fitGeneratedPlainTextSlidesWithDisplayFit(
        authored.map((slide) => {
          const map = document.slidesById[slide.id]
          // A reviewed slide may span sections. Only label it when unambiguous.
          const section = map?.lineIds.every(
            (id) => document.linesById[id]?.occurrenceId === map.occurrenceId
          )
            ? document.occurrencesById[map.occurrenceId]?.label
            : undefined
          return withGeneratedRoleContent(slide, { section, ...context.roleContent })
        }),
        { ...context, preservePageBreaks: true, contentType: 'song' }
      )
      return {
        slides,
        document: attachTrackingToFinalSlides(document, document.slides, slides, document.linesById)
      }
    }
  }
  const splitRules = resolveGeneratedSplitRules({
    templates: context.templates,
    assignments: context.assignments,
    contentType: 'song'
  })
  const built = buildLyricsToSlidesWithTracking(lyrics, idPrefix, {
    splitRules,
    languageTag: context.languageTag,
    songId: context.songId ?? idPrefix,
    songUpdatedAt: context.songUpdatedAt
  })
  const base = built.slides.map((slide) => withGeneratedRoleContent(slide, context.roleContent))
  if (base.length === 0) {
    return { slides: [], document: built.document }
  }

  const fitted = await fitGeneratedPlainTextSlidesWithDisplayFit(base, {
    templates: context.templates,
    assignments: context.assignments,
    defaultPresentationFont: context.defaultPresentationFont,
    contentType: 'song'
  })

  const document = attachTrackingToFinalSlides(
    built.document,
    built.logicalSlideMaps,
    fitted,
    built.document.linesById
  )

  return { slides: fitted, document }
}

export async function lyricsToSlidesWithDisplayFit(
  lyrics: string | null | undefined,
  idPrefix: string,
  context: LyricsDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  const result = await lyricsToSlidesWithDisplayFitAndTracking(lyrics, idPrefix, context)
  return result.slides
}
