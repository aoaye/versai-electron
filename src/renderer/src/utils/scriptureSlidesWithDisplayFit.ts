import type {
  DisplayTemplate,
  DisplayTemplateAssignments,
  AvailableBox,
  DisplayOutputId,
  DisplayTemplateRegion,
  DisplayTemplateSplitRules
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
import {
  applySplitRules,
  effectiveSplitRules,
  fitOrDetectOverflow,
  paginateGeneratedContent
} from '../../../shared/textMeasurement'
import { documentFromPlainText, documentPlainText } from '../../../shared/slideDocuments'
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
  /** Variant-materialized split rules applied before fit + pagination. */
  splitRules?: DisplayTemplateSplitRules | null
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
 * Docs that constrain group scale. Side-by-side includes primary and secondary as
 * separate measure targets against the column box (not primary-only).
 */
function scriptureGroupFitContents(
  slides: ProjectSlide[],
  arrangement: string
): RichTextDocument[] {
  const docs: RichTextDocument[] = []
  for (const slide of slides) {
    const primary = documentFromPlainText(scriptureBodyText(slide))
    const secondary = slide.scripture?.secondary?.text
    if (!secondary) {
      docs.push(primary)
      continue
    }
    if (arrangement === 'side-by-side') {
      docs.push(primary, documentFromPlainText(secondary))
    } else {
      docs.push(documentFromPlainText(`${scriptureBodyText(slide)}\n${secondary}`))
    }
  }
  return docs
}

/**
 * Map a pre-pagination / pre-split slide id to the first derived page id after
 * VRS-121 pagination (`${baseId}:p0`) and/or VRS-124 split rules (`${baseId}:r0`,
 * `${baseId}:r0:p0`, …). Falls back to baseId when no match exists.
 */
export function resolvePaginatedSlideId(
  baseId: string,
  slides: Array<{ id: string; sourceSlideId?: string }>
): string {
  const page0 = slides.find((s) => s.id === `${baseId}:p0`)
  if (page0) return page0.id
  // Split-rule chunks (`:rN`) before / without measurement pages.
  const rule0 = slides.find((s) => s.id === `${baseId}:r0`)
  if (rule0) return rule0.id
  const bySource = slides.find((s) => s.sourceSlideId === baseId)
  if (bySource) return bySource.id
  const exact = slides.find((s) => s.id === baseId)
  if (exact) return exact.id
  // Prefer first page of the first rule chunk when both split + paginate ran.
  const rule0Page = slides.find((s) => s.id.startsWith(`${baseId}:r0:p`))
  if (rule0Page) return rule0Page.id
  const anyRule = slides.find((s) => s.id.startsWith(`${baseId}:r`))
  if (anyRule) return anyRule.id
  const anyPage = slides.find((s) => s.id.startsWith(`${baseId}:p`))
  if (anyPage) return anyPage.id
  // Paginated pages of a rule chunk: sourceSlideId is `${baseId}:rN`.
  const byRuleSource = slides.find(
    (s) => typeof s.sourceSlideId === 'string' && s.sourceSlideId.startsWith(`${baseId}:r`)
  )
  if (byRuleSource) return byRuleSource.id
  return baseId
}

/**
 * Slice secondary text by character-ratio lockstep with a primary chunk range.
 * Prefer shared `[n]` verse markers when both sides share them.
 */
function sliceSecondaryForPrimaryRange(
  primaryPlain: string,
  secondaryPlain: string,
  startAbs: number,
  endAbs: number
): string {
  if (!secondaryPlain || primaryPlain.length <= 0) return ''
  const VERSE_RE = /\[\d+\]/g
  const primaryMarkers = [...primaryPlain.matchAll(VERSE_RE)]
  const secondaryMarkers = [...secondaryPlain.matchAll(VERSE_RE)]
  if (primaryMarkers.length > 0 && primaryMarkers.length === secondaryMarkers.length) {
    let startMarker = 0
    let endMarker = primaryMarkers.length
    for (let i = 0; i < primaryMarkers.length; i++) {
      const idx = primaryMarkers[i]!.index ?? 0
      if (idx <= startAbs) startMarker = i
      if (idx < endAbs) endMarker = i + 1
    }
    const secStart = secondaryMarkers[startMarker]?.index ?? 0
    const secEnd =
      endMarker < secondaryMarkers.length
        ? (secondaryMarkers[endMarker]!.index ?? secondaryPlain.length)
        : secondaryPlain.length
    return secondaryPlain.slice(secStart, secEnd).trim()
  }
  const secStart = Math.min(
    secondaryPlain.length,
    Math.round((startAbs / primaryPlain.length) * secondaryPlain.length)
  )
  const secEnd = Math.min(
    secondaryPlain.length,
    Math.round((endAbs / primaryPlain.length) * secondaryPlain.length)
  )
  return secondaryPlain.slice(secStart, secEnd).trim()
}

/**
 * Pre-split scripture slides by template split-rule budgets (primary + secondary
 * lockstep). No-op when rules are empty.
 */
export function expandScriptureSlidesBySplitRules(
  slides: ProjectSlide[],
  rules: DisplayTemplateSplitRules | undefined | null,
  languageTag?: string | null
): ProjectSlide[] {
  if (!effectiveSplitRules(rules) || slides.length === 0) return slides

  const out: ProjectSlide[] = []
  for (const slide of slides) {
    const primaryPlain = scriptureBodyText(slide)
    const chunks = applySplitRules(primaryPlain, rules, { languageTag, lineMode: 'newline' })
    if (chunks.length <= 1) {
      out.push(slide)
      continue
    }

    const secondaryPlain = slide.scripture?.secondary?.text ?? ''
    let cursor = 0
    chunks.forEach((chunk, chunkIndex) => {
      const text = documentPlainText(chunk).trim()
      if (!text) return
      let start = primaryPlain.indexOf(text, cursor)
      if (start < 0) start = cursor
      const end = start + text.length
      cursor = end
      while (
        cursor < primaryPlain.length &&
        (primaryPlain[cursor] === '\n' || primaryPlain[cursor] === ' ')
      ) {
        cursor += 1
      }

      const id = `${slide.id}:r${chunkIndex}`
      const next: ProjectSlide = {
        ...slide,
        id,
        text,
        // Preserve logical cue for verse-click / carousel; do not overwrite if
        // the input was already a derived page.
        sourceSlideId: slide.sourceSlideId ?? slide.id
      }
      if (slide.scripture?.primary) {
        const secondaryText = secondaryPlain
          ? sliceSecondaryForPrimaryRange(primaryPlain, secondaryPlain, start, end)
          : undefined
        next.scripture = {
          ...slide.scripture,
          primary: { ...slide.scripture.primary, text },
          ...(slide.scripture.secondary
            ? {
                secondary: {
                  ...slide.scripture.secondary,
                  text: secondaryText ?? ''
                }
              }
            : {})
        }
        const ref = slide.scripture.primary.reference
        const label = slide.scripture.primary.label
        if (ref && label) next.text = `${ref} (${label})\n\n${text}`
        else if (ref) next.text = `${ref}\n\n${text}`
      }
      out.push(next)
    })
  }
  return out.length > 0 ? out : slides
}

/**
 * Resolve variant-materialized scripture split rules without requiring DOM/fit.
 */
export function resolveScriptureSplitRules(
  context: ScriptureDisplayFitContext
): DisplayTemplateSplitRules {
  const authority = resolvePaginationAuthority(context.assignments)
  const template = resolveDisplayTemplate({
    templates: context.templates,
    assignments: context.assignments,
    outputId: authority,
    contentType: 'scripture'
  })
  const variant = resolveVariant({
    template,
    outputWidth: template.referenceWidth,
    outputHeight: template.referenceHeight
  })
  return variant.template.splitRules ?? {}
}

/**
 * Fit + paginate already-built scripture slides at a shared group scale.
 */
export async function fitAndPaginateScriptureSlides(
  slides: ProjectSlide[],
  fit: ScriptureFitOptions
): Promise<ProjectSlide[]> {
  if (slides.length === 0) return slides
  if (fit.region.sizeMode !== 'auto-fit' && fit.region.sizeMode !== 'fixed') {
    // Still honour split-rule budgets when measurement fit is not applicable.
    return expandScriptureSlidesBySplitRules(slides, fit.splitRules, fit.languageTag)
  }

  const preSplit = expandScriptureSlidesBySplitRules(slides, fit.splitRules, fit.languageTag)
  if (preSplit.length === 0) return preSplit

  const sourceGroupId = `scripture:${preSplit[0]!.id}`
  const arrangement = preSplit[0]?.scripture?.arrangement ?? 'stacked'
  const groupBox =
    arrangement === 'side-by-side' && fit.columnBoxes && fit.columnBoxes.length > 0
      ? fit.columnBoxes.reduce((narrowest, col) =>
          col.width * col.height < narrowest.width * narrowest.height ? col : narrowest
        )
      : fit.box

  const groupContents = scriptureGroupFitContents(preSplit, arrangement)
  const groupFit = await fitOrDetectOverflow({
    content: groupContents,
    region: fit.region,
    box: groupBox,
    measurer: fit.measurer,
    sourceGroupId
  })
  const scale = groupFit.resolvedScale

  const authoritativeOutputId = fit.authoritativeOutputId ?? 'audience'
  const templateRevision = fit.templateRevision ?? 0
  const out: ProjectSlide[] = []

  for (const slide of preSplit) {
    const pages = await paginateGeneratedContent({
      slide: {
        ...slide,
        resolvedFontScale: scale,
        fitSourceGroupId: sourceGroupId
      },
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

  return out.map((slide) =>
    slide.generatedContentType === 'scripture'
      ? slide
      : { ...slide, generatedContentType: 'scripture' as const }
  )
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
  return fitAndPaginateScriptureSlides(slides, fit)
}

function resolveScriptureDisplayFit(
  options: Pick<BuildScriptureSlidesOptions, 'arrangement'>,
  context: ScriptureDisplayFitContext
): ScriptureFitOptions | null {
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

  // DOM measurer requires a document; non-jsdom callers keep sync slides.
  if (typeof document === 'undefined') return null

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

  return {
    region: body,
    box,
    measurer,
    authoritativeOutputId: authority,
    templateRevision: template.revision,
    variantKey: variant.variantId ?? undefined,
    columnBoxes: columnBoxes && columnBoxes.length > 0 ? columnBoxes : undefined,
    splitRules: variant.template.splitRules
  }
}

/**
 * Primary scripture → slides path with display-template fit + pagination.
 * When template/box/DOM fit context is missing, still expands by variant
 * `splitRules` (parity with plain-text `!fit` behaviour).
 */
export async function buildScriptureSlidesWithDisplayFit(
  verses: ScriptureVerseInfo[],
  options: BuildScriptureSlidesOptions,
  context: ScriptureDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  const base = buildScriptureSlides(verses, options)
  if (base.length === 0) return base

  const fit = resolveScriptureDisplayFit(options, context)
  if (!fit) {
    const rules = resolveScriptureSplitRules(context)
    return expandScriptureSlidesBySplitRules(base, rules)
  }

  return buildScriptureSlidesWithFit(verses, options, fit)
}

/**
 * Fit + paginate already-built slides (e.g. after secondary alignment) using
 * display-template authority geometry. When fit context is unavailable, still
 * expands by variant-materialized `splitRules`.
 */
export async function fitScriptureSlidesWithDisplayFit(
  slides: ProjectSlide[],
  options: Pick<BuildScriptureSlidesOptions, 'arrangement'> = {},
  context: ScriptureDisplayFitContext = {}
): Promise<ProjectSlide[]> {
  if (slides.length === 0) return slides
  const fit = resolveScriptureDisplayFit(
    { arrangement: options.arrangement ?? slides[0]?.scripture?.arrangement },
    context
  )
  if (!fit) {
    const rules = resolveScriptureSplitRules(context)
    return expandScriptureSlidesBySplitRules(slides, rules)
  }
  return fitAndPaginateScriptureSlides(slides, fit)
}
