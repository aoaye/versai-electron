import type {
  AvailableBox,
  DisplayContentType,
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments,
  DisplayTemplateRegion,
  DisplayTemplateSplitRules
} from '../../../shared/displayTemplates/types'
import {
  resolveAvailableBox,
  resolveDisplayTemplate,
  resolvePaginationAuthority,
  resolveVariant
} from '../../../shared/displayTemplates'
import type { ProjectSlide } from '../../../shared/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import {
  applySplitRules,
  effectiveSplitRules,
  fitGeneratedSlideGroup,
  paginateGeneratedContent
} from '../../../shared/textMeasurement'
import { documentFromPlainText, documentPlainText } from '../../../shared/slideDocuments'
import { createDomTextMeasurer } from './domTextMeasurer'
import type { PresentationFontId } from './outputBranding'

export interface GeneratedDisplayFitContext {
  preservePageBreaks?: boolean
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
  /** Variant-materialized split rules applied before fit + pagination. */
  splitRules?: DisplayTemplateSplitRules | null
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
 * Expand generated plain-text slides by template split-rule budgets before fit.
 * No-op when rules are empty/invalid. Preserves roleContent.section on chunks.
 */
export function expandSlidesBySplitRules(
  slides: ProjectSlide[],
  rules: DisplayTemplateSplitRules | undefined | null,
  languageTag?: string | null
): ProjectSlide[] {
  if (!effectiveSplitRules(rules) || slides.length === 0) return slides

  const out: ProjectSlide[] = []
  for (const slide of slides) {
    if (isAuthoredSlideExemptFromGeneratedPagination(slide)) {
      out.push(slide)
      continue
    }
    const sourceText = slide.roleContent?.body ?? slide.text ?? ''
    const chunks = applySplitRules(sourceText, rules, { languageTag, lineMode: 'newline' })
    if (chunks.length <= 1) {
      const only = chunks[0]
      if (!only) continue
      const text = documentPlainText(only).trim()
      if (!text) continue
      out.push({
        ...slide,
        text,
        roleContent: slide.roleContent ? { ...slide.roleContent, body: text } : slide.roleContent
      })
      continue
    }

    chunks.forEach((chunk, chunkIndex) => {
      const text = documentPlainText(chunk).trim()
      if (!text) return
      const id = chunks.length === 1 ? slide.id : `${slide.id}:r${chunkIndex}`
      const next: ProjectSlide = {
        ...slide,
        id,
        text,
        richText: chunk
      }
      if (slide.roleContent) {
        next.roleContent = { ...slide.roleContent, body: text }
      }
      out.push(next)
    })
  }
  return out
}

/**
 * Fit + paginate already-built plain-text generated slides at a shared group scale.
 * Callers supply region/box/measurer (tests inject `createFakeTextMeasurer`).
 * Split rules (when present) pre-chunk content before fit + measurement pagination.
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

  const preSplit = expandSlidesBySplitRules(slides, fit.splitRules, fit.languageTag)
  if (preSplit.length === 0) return preSplit

  const sourceGroupId = fit.sourceGroupId ?? `generated:${contentType}:${preSplit[0]!.id}`
  const fitted = await fitGeneratedSlideGroup(preSplit, {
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

/**
 * Resolve variant-materialized split rules for a content-type row without requiring DOM.
 */
export function resolveGeneratedSplitRules(
  context: GeneratedDisplayFitContext
): DisplayTemplateSplitRules {
  const authority = resolvePaginationAuthority(context.assignments)
  const template = resolveDisplayTemplate({
    templates: context.templates,
    assignments: context.assignments,
    outputId: authority,
    contentType: context.contentType
  })
  const variant = resolveVariant({
    template,
    outputWidth: template.referenceWidth,
    outputHeight: template.referenceHeight
  })
  return variant.template.splitRules ?? {}
}

export function resolveGeneratedPlainTextDisplayFit(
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
    variantKey: variant.variantId ?? undefined,
    splitRules: variant.template.splitRules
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
  if (!fit) {
    // Still honour split rules when DOM/fit context is unavailable.
    const rules = context.preservePageBreaks ? null : resolveGeneratedSplitRules(context)
    const expanded = expandSlidesBySplitRules(slides, rules)
    return withGeneratedContentType(expanded, context.contentType)
  }

  const pages = await fitAndPaginateGeneratedPlainTextSlides(
    slides,
    context.preservePageBreaks ? { ...fit, splitRules: null } : fit,
    context.contentType
  )
  return withGeneratedContentType(pages, context.contentType)
}
