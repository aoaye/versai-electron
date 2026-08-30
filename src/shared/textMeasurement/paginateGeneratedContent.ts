import type {
  AvailableBox,
  DisplayOutputId,
  DisplayTemplateRegion
} from '../displayTemplates/types'
import { extractDocumentRange, documentFromPlainText } from '../slideDocuments/richText/ops'
import {
  absoluteToPosition,
  documentPlainText,
  type DocumentPosition
} from '../slideDocuments/richText/positions'
import type { RichTextDocument } from '../slideDocuments/types'
import { segmentGraphemes, segmentSentences, segmentWords } from '../textSegmenter'
import type { GeneratedFitSlideBase } from './fitGeneratedSlideContent'
import { fitOrDetectOverflow } from './fitOrDetectOverflow'
import { hashGeneratedContent } from './generatedPageHash'
import type { TextMeasureBoxPx, TextMeasurer } from './types'

/** Minimal slide shape for pagination — avoids importing ProjectSlide (cycle). */
export type PaginateSlideBase = GeneratedFitSlideBase & {
  id: string
  text?: string
  scripture?: {
    primary?: { text?: string; reference?: string; label?: string }
    secondary?: { text?: string; reference?: string; label?: string }
    arrangement?: string
    secondaryStatus?: string
  }
  pageIndex?: number
  pageCount?: number
  sourceSlideId?: string
  templateRevision?: number
  variantKey?: string
  contentHash?: string
  authoritativeOutputId?: DisplayOutputId
}

export interface PaginateGeneratedContentInput<T extends PaginateSlideBase = PaginateSlideBase> {
  /** Pre-built generated slide (text / richText / scripture); not native authored. */
  slide: T
  content: RichTextDocument
  region: DisplayTemplateRegion
  /** Authoritative output box only. */
  box: Pick<AvailableBox, 'width' | 'height'> | AvailableBox
  measurer: TextMeasurer
  sourceSlideId: string
  authoritativeOutputId: DisplayOutputId
  templateRevision: number
  variantKey?: string
  languageTag?: string | null
  /** Optional dual column boxes when measuring side-by-side scripture. */
  columnBoxes?: AvailableBox[]
  /**
   * Optional secondary document measured in lockstep (stacked dual) or against
   * the narrower column (side-by-side). Page breaks prefer shared verse markers.
   */
  secondaryContent?: RichTextDocument
  /**
   * When set (e.g. after `fitGeneratedSlideGroup`), pack at this shared scale and
   * skip a second auto-fit binary search.
   */
  resolvedScale?: number
  /** Preserve VRS-120 group id when it differs from sourceSlideId (lyrics). */
  fitSourceGroupId?: string
}

const VERSE_BREAK_RE = /\[\d+\]/g
const CLAUSE_BREAK_RE = /[,;:—–]\s+/g

function isEmptyContent(doc: RichTextDocument): boolean {
  return documentPlainText(doc).trim().length === 0
}

function resolveMeasureBox(
  box: Pick<AvailableBox, 'width' | 'height'>,
  columnBoxes?: AvailableBox[]
): TextMeasureBoxPx {
  if (columnBoxes && columnBoxes.length > 0) {
    let narrowest = columnBoxes[0]!
    for (const col of columnBoxes) {
      if (col.width * col.height < narrowest.width * narrowest.height) {
        narrowest = col
      }
    }
    return { width: Math.max(0, narrowest.width), height: Math.max(0, narrowest.height) }
  }
  return { width: Math.max(0, box.width), height: Math.max(0, box.height) }
}

function endPosition(doc: RichTextDocument): DocumentPosition {
  if (doc.blocks.length === 0) return { blockIndex: 0, offset: 0 }
  const last = doc.blocks.length - 1
  return {
    blockIndex: last,
    offset: documentPlainText({ blocks: [doc.blocks[last]!] }).length
  }
}

/** Absolute offsets (exclusive end of a prefix) where a break is allowed, by preference tier. */
function collectBreakOffsets(
  plain: string,
  languageTag?: string | null
): {
  verse: number[]
  paragraph: number[]
  sentence: number[]
  clause: number[]
  word: number[]
  grapheme: number[]
} {
  const verse: number[] = []
  for (const match of plain.matchAll(VERSE_BREAK_RE)) {
    // Break before the next verse marker (keep marker with following verse).
    if (match.index !== undefined && match.index > 0) {
      verse.push(match.index)
    }
  }

  const paragraph: number[] = []
  for (let i = 0; i < plain.length; i++) {
    if (plain[i] === '\n' && i + 1 < plain.length) {
      paragraph.push(i + 1)
    }
  }

  const sentence: number[] = []
  {
    const segments = segmentSentences(plain, languageTag)
    if (segments.length > 0) {
      let searchFrom = 0
      for (let i = 0; i < segments.length - 1; i++) {
        const seg = segments[i]!.segment
        const at = plain.indexOf(seg, searchFrom)
        if (at < 0) continue
        const end = at + seg.length
        let next = end
        while (next < plain.length && /\s/.test(plain[next]!)) next++
        if (next > 0 && next < plain.length) sentence.push(next)
        searchFrom = end
      }
    }
  }

  const clause: number[] = []
  for (const match of plain.matchAll(CLAUSE_BREAK_RE)) {
    if (match.index !== undefined) {
      const end = match.index + match[0].length
      if (end > 0 && end < plain.length) clause.push(end)
    }
  }

  const word: number[] = []
  {
    const segments = segmentWords(plain, languageTag)
    let searchFrom = 0
    for (const part of segments) {
      if (!part.isWordLike && part.segment.trim().length === 0) {
        // whitespace between words — break after whitespace
        const at = plain.indexOf(part.segment, searchFrom)
        if (at >= 0) {
          const end = at + part.segment.length
          if (end > 0 && end < plain.length) word.push(end)
          searchFrom = end
        }
        continue
      }
      const at = plain.indexOf(part.segment, searchFrom)
      if (at < 0) continue
      const end = at + part.segment.length
      // Prefer break after following whitespace when present
      let next = end
      while (next < plain.length && /\s/.test(plain[next]!)) next++
      if (next > 0 && next < plain.length) word.push(next)
      else if (end > 0 && end < plain.length) word.push(end)
      searchFrom = end
    }
  }

  const grapheme: number[] = []
  {
    let abs = 0
    for (const part of segmentGraphemes(plain, languageTag)) {
      abs += part.segment.length
      if (abs > 0 && abs < plain.length) grapheme.push(abs)
    }
  }

  return { verse, paragraph, sentence, clause, word, grapheme }
}

async function prefixFits(
  content: RichTextDocument,
  endAbs: number,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  measurer: TextMeasurer,
  scale: number,
  secondary?: RichTextDocument
): Promise<boolean> {
  if (endAbs <= 0) return true
  const end = absoluteToPosition(content, endAbs)
  const prefix = extractDocumentRange(content, {
    start: { blockIndex: 0, offset: 0 },
    end
  })
  if (isEmptyContent(prefix)) return true
  const primary = await Promise.resolve(measurer.measureTextBlock(prefix, region, boxPx, scale))
  if (!primary.fits) return false
  if (!secondary || isEmptyContent(secondary)) return true
  // Lockstep: measure secondary prefix at the same absolute ratio when lengths differ.
  const secPlain = documentPlainText(secondary)
  const priPlainLen = Math.max(1, documentPlainText(content).length)
  const secEnd = Math.min(secPlain.length, Math.round((endAbs / priPlainLen) * secPlain.length))
  const secPrefix = extractDocumentRange(secondary, {
    start: { blockIndex: 0, offset: 0 },
    end: absoluteToPosition(secondary, secEnd)
  })
  if (isEmptyContent(secPrefix)) return true
  const secMeasure = await Promise.resolve(
    measurer.measureTextBlock(secPrefix, region, boxPx, scale)
  )
  return secMeasure.fits
}

async function findMaxFittingOffset(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  measurer: TextMeasurer,
  scale: number,
  languageTag: string | null | undefined,
  secondary?: RichTextDocument
): Promise<number> {
  const plain = documentPlainText(content)
  const total = plain.length
  if (total === 0) return 0
  if (await prefixFits(content, total, region, boxPx, measurer, scale, secondary)) {
    return total
  }

  const graphemeEnds = collectBreakOffsets(plain, languageTag).grapheme
  const candidates = [...graphemeEnds, total]
  let lo = 0
  let hi = candidates.length - 1
  let best = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const abs = candidates[mid]!
    if (await prefixFits(content, abs, region, boxPx, measurer, scale, secondary)) {
      best = abs
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  // Ensure progress: at least one grapheme when nothing fits (degenerate box).
  if (best <= 0 && graphemeEnds.length > 0) return graphemeEnds[0]!
  if (best <= 0) return Math.min(1, total)
  return best
}

function chooseBreakOffset(plain: string, maxFit: number, languageTag?: string | null): number {
  if (maxFit >= plain.length) return plain.length
  if (maxFit <= 0) {
    const g = collectBreakOffsets(plain, languageTag).grapheme
    return g[0] ?? Math.min(1, plain.length)
  }
  const tiers = collectBreakOffsets(plain, languageTag)
  const order: Array<keyof typeof tiers> = [
    'verse',
    'paragraph',
    'sentence',
    'clause',
    'word',
    'grapheme'
  ]
  for (const tier of order) {
    const candidates = tiers[tier].filter((c) => c > 0 && c <= maxFit)
    if (candidates.length > 0) {
      return Math.max(...candidates)
    }
  }
  return maxFit
}

function sliceSecondaryByRatio(
  secondary: RichTextDocument | undefined,
  primaryTotal: number,
  startAbs: number,
  endAbs: number
): RichTextDocument | undefined {
  if (!secondary) return undefined
  const secPlain = documentPlainText(secondary)
  if (secPlain.length === 0 || primaryTotal <= 0) return undefined
  const secStart = Math.min(
    secPlain.length,
    Math.round((startAbs / primaryTotal) * secPlain.length)
  )
  const secEnd = Math.min(secPlain.length, Math.round((endAbs / primaryTotal) * secPlain.length))
  if (secEnd <= secStart) return documentFromPlainText('')
  return extractDocumentRange(secondary, {
    start: absoluteToPosition(secondary, secStart),
    end: absoluteToPosition(secondary, secEnd)
  })
}

function stampPageMetadata<T extends PaginateSlideBase>(
  slide: T,
  args: {
    pageIndex: number
    pageCount: number
    sourceSlideId: string
    resolvedFontScale: number
    contentHash: string
    authoritativeOutputId: DisplayOutputId
    templateRevision: number
    variantKey?: string
    fitSourceGroupId?: string
    fitOverflows: boolean
    fitOverflowPosition?: DocumentPosition
  }
): T {
  const next: T = {
    ...slide,
    id: `${args.sourceSlideId}:p${args.pageIndex}`,
    pageIndex: args.pageIndex,
    pageCount: args.pageCount,
    sourceSlideId: args.sourceSlideId,
    resolvedFontScale: args.resolvedFontScale,
    contentHash: args.contentHash,
    authoritativeOutputId: args.authoritativeOutputId,
    templateRevision: args.templateRevision,
    fitSourceGroupId: args.fitSourceGroupId ?? args.sourceSlideId,
    fitOverflows: args.fitOverflows
  }
  if (args.variantKey !== undefined) next.variantKey = args.variantKey
  else delete next.variantKey
  if (args.fitOverflows && args.fitOverflowPosition) {
    next.fitOverflowPosition = args.fitOverflowPosition
  } else {
    delete next.fitOverflowPosition
    next.fitOverflows = false
  }
  return next
}

function applyPageContent<T extends PaginateSlideBase>(
  base: T,
  pageDoc: RichTextDocument,
  secondaryPage?: RichTextDocument
): T {
  const body = documentPlainText(pageDoc)
  const next: T = {
    ...base,
    richText: pageDoc,
    text: body
  }
  if (base.scripture?.primary) {
    const primary = { ...base.scripture.primary, text: body }
    let secondary = base.scripture.secondary
    if (secondary && secondaryPage) {
      secondary = { ...secondary, text: documentPlainText(secondaryPage) }
    } else if (secondary && !secondaryPage) {
      secondary = { ...secondary, text: '' }
    }
    next.scripture = {
      ...base.scripture,
      primary,
      ...(secondary ? { secondary } : {})
    }
    const ref = primary.reference
    const label = primary.label
    if (ref && label) {
      next.text = `${ref} (${label})\n\n${body}`
    } else if (ref) {
      next.text = `${ref}\n\n${body}`
    }
  }
  return next
}

/**
 * Fit once via `fitOrDetectOverflow`, then pack overflowing content into flat pages
 * at the shared resolved scale. Never re-implements binary-search auto-fit.
 *
 * Authored native slides must not be passed here (VRS-156 / VRS-121 exclusion).
 */
export async function paginateGeneratedContent<T extends PaginateSlideBase>(
  input: PaginateGeneratedContentInput<T>
): Promise<T[]> {
  const {
    slide,
    content,
    region,
    box,
    measurer,
    sourceSlideId,
    authoritativeOutputId,
    templateRevision,
    variantKey,
    languageTag,
    columnBoxes,
    secondaryContent,
    resolvedScale: resolvedScaleOverride,
    fitSourceGroupId
  } = input

  const boxPx = resolveMeasureBox(box, columnBoxes)
  const contentHash = hashGeneratedContent(content, {
    scripturePrimary: slide.scripture?.primary?.text,
    scriptureSecondary: slide.scripture?.secondary?.text,
    fontFamily: region.textStyle.fontFamily
  })

  let resolvedScale: number
  let initialFits: boolean
  let initialOverflow: DocumentPosition | undefined

  if (typeof resolvedScaleOverride === 'number' && resolvedScaleOverride > 0) {
    resolvedScale = resolvedScaleOverride
    const measureDocs = secondaryContent ? [content, secondaryContent] : [content]
    let fits = true
    let overflow: DocumentPosition | undefined
    for (const doc of measureDocs) {
      if (isEmptyContent(doc)) continue
      const result = await Promise.resolve(
        measurer.measureTextBlock(doc, region, boxPx, resolvedScale)
      )
      if (!result.fits) {
        fits = false
        overflow = result.overflowPosition
        break
      }
    }
    initialFits = fits
    initialOverflow = overflow
  } else {
    const fit = await fitOrDetectOverflow({
      content: secondaryContent ? [content, secondaryContent] : content,
      region,
      box: boxPx,
      measurer,
      sourceGroupId: sourceSlideId
    })
    resolvedScale = fit.resolvedScale
    initialFits = fit.fits
    initialOverflow = fit.overflowPosition
  }

  const stampArgs = {
    sourceSlideId,
    resolvedFontScale: resolvedScale,
    contentHash,
    authoritativeOutputId,
    templateRevision,
    variantKey,
    fitSourceGroupId: fitSourceGroupId ?? sourceSlideId
  }

  const stampSingle = (fits: boolean, overflowPosition?: DocumentPosition): T[] => {
    const stamped = stampPageMetadata(applyPageContent(slide, content, secondaryContent), {
      pageIndex: 0,
      pageCount: 1,
      ...stampArgs,
      fitOverflows: !fits,
      fitOverflowPosition: overflowPosition
    })
    // Preserve original id for the single-page (no split) case so continuous
    // scripture / stanza ids stay stable when content fits.
    stamped.id = slide.id || `${sourceSlideId}:p0`
    return [stamped]
  }

  if (isEmptyContent(content) || (initialFits && boxPx.width > 0 && boxPx.height > 0)) {
    return stampSingle(true)
  }

  // Fixed or auto-fit still overflowing at the resolved scale → pack pages.
  const pages: T[] = []
  let remaining = content
  let remainingSecondary = secondaryContent
  const maxPages = Math.max(2, documentPlainText(content).length + 1)
  let guard = 0

  while (!isEmptyContent(remaining) && guard < maxPages) {
    guard++
    const plain = documentPlainText(remaining)
    const remainingLen = plain.length
    const fitsWhole = await prefixFits(
      remaining,
      remainingLen,
      region,
      boxPx,
      measurer,
      resolvedScale,
      remainingSecondary
    )
    if (fitsWhole) {
      pages.push(applyPageContent(slide, remaining, remainingSecondary))
      break
    }

    const maxFit = await findMaxFittingOffset(
      remaining,
      region,
      boxPx,
      measurer,
      resolvedScale,
      languageTag,
      remainingSecondary
    )
    let breakAt = chooseBreakOffset(plain, maxFit, languageTag)
    if (breakAt <= 0) breakAt = Math.min(1, remainingLen)
    if (breakAt >= remainingLen) {
      pages.push(applyPageContent(slide, remaining, remainingSecondary))
      break
    }

    const pageDoc = extractDocumentRange(remaining, {
      start: { blockIndex: 0, offset: 0 },
      end: absoluteToPosition(remaining, breakAt)
    })
    const restDoc = extractDocumentRange(remaining, {
      start: absoluteToPosition(remaining, breakAt),
      end: endPosition(remaining)
    })
    const pageSecondary = sliceSecondaryByRatio(remainingSecondary, remainingLen, 0, breakAt)
    const restSecondary = sliceSecondaryByRatio(
      remainingSecondary,
      remainingLen,
      breakAt,
      remainingLen
    )

    pages.push(applyPageContent(slide, pageDoc, pageSecondary))
    remaining = restDoc
    remainingSecondary = restSecondary
  }

  if (pages.length === 0) {
    return stampSingle(false, initialOverflow)
  }

  const pageCount = pages.length
  return pages.map((page, pageIndex) =>
    stampPageMetadata(page, {
      pageIndex,
      pageCount,
      ...stampArgs,
      fitOverflows: false
    })
  )
}
