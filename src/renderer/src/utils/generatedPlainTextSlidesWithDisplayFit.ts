import type {
  AvailableBox,
  DisplayContentType,
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments,
  DisplayTemplateRegion
} from '../../../shared/displayTemplates/types'
import {
  resolveAvailableBox,
  resolveDisplayTemplate,
  resolvePaginationAuthority,
  resolveVariant
} from '../../../shared/displayTemplates'
import type { ProjectSlide } from '../../../shared/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import { fitGeneratedSlideGroup, paginateGeneratedContent } from '../../../shared/textMeasurement'
import { documentFromPlainText } from '../../../shared/slideDocuments'
import { createDomTextMeasurer } from './domTextMeasurer'
import type { PresentationFontId } from './outputBranding'

export interface GeneratedDisplayFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  /** Matches compositor `defaultPresentationFont` when regions omit fontFamily. */
  defaultPresentationFont?: PresentationFontId | string
  /** Assignment-matrix row used to resolve the authoritative template. */
  contentType: DisplayContentType
}

export interface GeneratedRoleContentOptions {
  title?: string
  section?: string
  caption?: string
}

export interface GeneratedPlainTextFitOptions {
  region: DisplayTemplateRegion
  box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
  measurer: TextMeasurer
  authoritativeOutputId?: DisplayOutputId
  templateRevision?: number
  variantKey?: string
  sourceGroupId?: string
  languageTag?: string | null
}

/**
 * Authored decks (native elements, legacy non-text-only layouts) must never enter
 * generated fit/pagination. VRS-156 owns authored overflow.
 */
export function isAuthoredSlideExemptFromGeneratedPagination(slide: ProjectSlide): boolean {
  if (slide.elements && slide.elements.length > 0) return true
  if (slide.layout && slide.layout !== 'text-only') return true
  return false
}

/**
 * Stamp semantic role text when producers have it. Never invents filename overlays.
 * Body always mirrors `slide.text` when body is unset.
 */
export function withGeneratedRoleContent(
  slide: ProjectSlide,
  options: GeneratedRoleContentOptions = {}
): ProjectSlide {
  const body = slide.roleContent?.body ?? slide.text ?? ''
  const roleContent: NonNullable<ProjectSlide['roleContent']> = {
    ...slide.roleContent,
    ...(body ? { body } : {})
  }
  if (options.title) roleContent.title = options.title
  if (options.section) roleContent.section = options.section
  if (options.caption) roleContent.caption = options.caption
  return { ...slide, roleContent }
}

/**
 * Fit + paginate already-built plain-text generated slides at a shared group scale.
 * Callers supply region/box/measurer (tests inject `createFakeTextMeasurer`).
 */
export async function fitAndPaginateGeneratedPlainTextSlides(
  slides: ProjectSlide[],
  fit: GeneratedPlainTextFitOptions,
  contentType: DisplayContentType = 'presentation'
): Promise<ProjectSlide[]> {
  if (slides.length === 0) return slides
  if (slides.some(isAuthoredSlideExemptFromGeneratedPagination)) return slides
  if (fit.region.sizeMode !== 'auto-fit' && fit.region.sizeMode !== 'fixed') {
    return slides
  }

  const sourceGroupId = fit.sourceGroupId ?? `generated:${contentType}:${slides[0]!.id}`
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

function resolveGeneratedPlainTextDisplayFit(
  context: GeneratedDisplayFitContext
): GeneratedPlainTextFitOptions | null {
  const authority = resolvePaginationAuthority(context.assignments)
  const template = resolveDisplayTemplate({
    templates: context.templates,
    assignments: context.assignments,
    outputId: authority,
    contentType: context.contentType
  })
  const body =
    template.regions.find((region) => region.role === 'body' && region.visible) ??
    template.regions.find((region) => region.visible)
  if (!body) return null
  if (body.sizeMode !== 'auto-fit' && body.sizeMode !== 'fixed') return null

  const box = resolveAvailableBox({
    template,
    regionId: body.id,
    outputWidth: template.referenceWidth,
    outputHeight: template.referenceHeight,
    fitMode: 'none'
  })
  if (!box || box.width <= 0 || box.height <= 0) return null

  // DOM measurer requires a document; non-jsdom callers keep bare slides.
  if (typeof document === 'undefined') return null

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

  return {
    region: body,
    box,
    measurer,
    authoritativeOutputId: authority,
    templateRevision: template.revision,
    variantKey: variant.variantId ?? undefined
  }
}

/**
 * Stamp the assignment-matrix row used for generation so live/preview resolve
 * works without an agenda item (library transient cues).
 */
export function withGeneratedContentType(
  slides: ProjectSlide[],
  contentType: DisplayContentType
): ProjectSlide[] {
  return slides.map((slide) =>
    slide.generatedContentType === contentType
      ? slide
      : { ...slide, generatedContentType: contentType }
  )
}

/**
 * Fit + paginate generated plain-text slides using the assignment matrix row for
 * `context.contentType`. Authored slides are returned unchanged. Falls back to
 * input slides when template/box/DOM context is unavailable.
 */
export async function fitGeneratedPlainTextSlidesWithDisplayFit(
  slides: ProjectSlide[],
  context: GeneratedDisplayFitContext
): Promise<ProjectSlide[]> {
  if (slides.length === 0) return slides
  if (slides.some(isAuthoredSlideExemptFromGeneratedPagination)) {
    return withGeneratedContentType(slides, context.contentType)
  }

  const fit = resolveGeneratedPlainTextDisplayFit(context)
  if (!fit) return withGeneratedContentType(slides, context.contentType)

  const pages = await fitAndPaginateGeneratedPlainTextSlides(slides, fit, context.contentType)
  return withGeneratedContentType(pages, context.contentType)
}
