import type {
  DisplayTemplate,
  DisplayTemplateAssignments
} from '../../../shared/displayTemplates/types'
import {
  resolveAvailableBox,
  resolveDisplayTemplate,
  resolvePaginationAuthority,
  resolveVariant
} from '../../../shared/displayTemplates'
import type { ProjectSlide } from '../../../shared/types'
import { createDomTextMeasurer } from './domTextMeasurer'
import { lyricsToSlides, lyricsToSlidesWithFit } from './lyricsToSlides'
import type { PresentationFontId } from './outputBranding'

export interface LyricsDisplayFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  /** Matches compositor `defaultPresentationFont` when regions omit fontFamily. */
  defaultPresentationFont?: PresentationFontId | string
}

/**
 * Primary song/lyrics → slides path with VRS-120 fit metadata and VRS-121
 * pagination when a display template body region + AvailableBox can be resolved.
 *
 * Uses pagination-authority geometry (default Audience) and content type
 * `presentation` until VRS-123 wires song-specific assignments. Falls back to
 * bare `lyricsToSlides` when template/box context is unavailable.
 */
export async function lyricsToSlidesWithDisplayFit(
  lyrics: string | null | undefined,
  idPrefix: string,
  context: LyricsDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  const base = lyricsToSlides(lyrics, idPrefix)
  if (base.length === 0) return base

  const authority = resolvePaginationAuthority(context.assignments)
  const template = resolveDisplayTemplate({
    templates: context.templates,
    assignments: context.assignments,
    outputId: authority,
    contentType: 'presentation'
  })
  const body =
    template.regions.find((region) => region.role === 'body' && region.visible) ??
    template.regions.find((region) => region.visible)
  if (!body) return base
  if (body.sizeMode !== 'auto-fit' && body.sizeMode !== 'fixed') return base

  const box = resolveAvailableBox({
    template,
    regionId: body.id,
    outputWidth: template.referenceWidth,
    outputHeight: template.referenceHeight,
    fitMode: 'none'
  })
  if (!box || box.width <= 0 || box.height <= 0) return base

  // DOM measurer requires a document; non-jsdom callers keep bare lyrics slides.
  if (typeof document === 'undefined') return base

  const variant = resolveVariant({
    template,
    outputWidth: template.referenceWidth,
    outputHeight: template.referenceHeight
  })

  const measurer = createDomTextMeasurer({
    templateRevision: template.revision,
    referenceWidth: template.referenceWidth,
    containerWidth: box.frameWidth > 0 ? box.frameWidth : template.referenceWidth,
    fallbackFontFamily: context.defaultPresentationFont ?? 'sans'
  })

  return lyricsToSlidesWithFit(lyrics, idPrefix, {
    region: body,
    box,
    measurer,
    sourceGroupId: `lyrics:${idPrefix}`,
    authoritativeOutputId: authority,
    templateRevision: template.revision,
    variantKey: variant.variantId ?? undefined
  })
}
