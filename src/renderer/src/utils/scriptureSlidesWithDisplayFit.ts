import type {
  DisplayTemplate,
  DisplayTemplateAssignments,
  AvailableBox,
  DisplayOutputId,
  DisplayTemplateRegion
} from '../../../shared/displayTemplates/types'
import {
  resolveAvailableBox,
  resolveColumnAvailableBox,
  resolveDisplayTemplate,
  resolvePaginationAuthority,
  resolveVariant
} from '../../../shared/displayTemplates'
import type { ProjectSlide } from '../../../shared/types'
import type { TextMeasurer } from '../../../shared/textMeasurement'
import { fitGeneratedSlideGroup, paginateGeneratedContent } from '../../../shared/textMeasurement'
import { documentFromPlainText } from '../../../shared/slideDocuments'
import type { RichTextDocument } from '../../../shared/slideDocuments/types'
import { createDomTextMeasurer } from './domTextMeasurer'
import type { PresentationFontId } from './outputBranding'
import { buildScriptureSlides, type BuildScriptureSlidesOptions } from './scriptureSlides'
import type { ScriptureVerseInfo } from '../../../shared/types'

export interface ScriptureFitOptions {
  region: DisplayTemplateRegion
  box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
  measurer: TextMeasurer
  authoritativeOutputId?: DisplayOutputId
  templateRevision?: number
  variantKey?: string
  languageTag?: string | null
  columnBoxes?: AvailableBox[]
}

export interface ScriptureDisplayFitContext {
  templates?: DisplayTemplate[]
  assignments?: DisplayTemplateAssignments
  defaultPresentationFont?: PresentationFontId | string
}

function scriptureBodyText(slide: ProjectSlide): string {
  return slide.scripture?.primary?.text ?? slide.text ?? ''
}

function scriptureSecondaryDoc(slide: ProjectSlide): RichTextDocument | undefined {
  const text = slide.scripture?.secondary?.text
  return text ? documentFromPlainText(text) : undefined
}

/**
 * Fit + paginate generated scripture slides at a shared group scale.
 * Sync `buildScriptureSlides` remains for text-only callers.
 */
export async function buildScriptureSlidesWithFit(
  verses: ScriptureVerseInfo[],
  options: BuildScriptureSlidesOptions,
  fit: ScriptureFitOptions
): Promise<ProjectSlide[]> {
  const slides = buildScriptureSlides(verses, options)
  if (slides.length === 0) return slides
  if (fit.region.sizeMode !== 'auto-fit' && fit.region.sizeMode !== 'fixed') {
    return slides
  }

  const sourceGroupId = `scripture:${slides[0]!.id}`
  const fitted = await fitGeneratedSlideGroup(slides, {
    region: fit.region,
    box: fit.box,
    measurer: fit.measurer,
    sourceGroupId,
    contentForSlide: (slide) => documentFromPlainText(scriptureBodyText(slide))
  })

  const scale = fitted[0]?.resolvedFontScale ?? 1
  const authoritativeOutputId = fit.authoritativeOutputId ?? 'audience'
  const templateRevision = fit.templateRevision ?? 0
  const out: ProjectSlide[] = []

  for (const slide of fitted) {
    const pages = await paginateGeneratedContent({
      slide,
      content: documentFromPlainText(scriptureBodyText(slide)),
      secondaryContent: scriptureSecondaryDoc(slide),
      region: fit.region,
      box: fit.box,
      measurer: fit.measurer,
      sourceSlideId: slide.id,
      authoritativeOutputId,
      templateRevision,
      variantKey: fit.variantKey,
      languageTag: fit.languageTag,
      columnBoxes: fit.columnBoxes,
      resolvedScale: scale,
      fitSourceGroupId: sourceGroupId
    })
    out.push(...pages)
  }

  return out
}

/**
 * Primary scripture → slides path with display-template fit + pagination.
 * Falls back to sync `buildScriptureSlides` when template/box context is missing.
 */
export async function buildScriptureSlidesWithDisplayFit(
  verses: ScriptureVerseInfo[],
  options: BuildScriptureSlidesOptions,
  context: ScriptureDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  const base = buildScriptureSlides(verses, options)
  if (base.length === 0) return base

  const authority = resolvePaginationAuthority(context.assignments)
  const template = resolveDisplayTemplate({
    templates: context.templates,
    assignments: context.assignments,
    outputId: authority,
    contentType: 'scripture'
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

  // DOM measurer requires a document; non-jsdom callers keep sync slides.
  if (typeof document === 'undefined') return base

  const arrangement = options.arrangement ?? 'stacked'
  let columnBoxes: AvailableBox[] | undefined
  if (arrangement === 'side-by-side') {
    columnBoxes = [resolveColumnAvailableBox(box, 0, 2), resolveColumnAvailableBox(box, 1, 2)]
  }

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

  return buildScriptureSlidesWithFit(verses, options, {
    region: body,
    box,
    measurer,
    authoritativeOutputId: authority,
    templateRevision: template.revision,
    variantKey: variant.variantId ?? undefined,
    columnBoxes: columnBoxes && columnBoxes.length > 0 ? columnBoxes : undefined
  })
}
