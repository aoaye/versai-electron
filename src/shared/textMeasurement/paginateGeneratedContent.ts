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
  roleContent?: Partial<Record<string, string>>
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

type DualMeasureMode = 'primary-only' | 'stacked' | 'side-by-side'

function resolveDualMeasureMode(
  secondary: RichTextDocument | undefined,
  columnBoxes: AvailableBox[] | undefined,
  arrangement?: string
): DualMeasureMode {
  if (!secondary || isEmptyContent(secondary)) return 'primary-only'
  if (arrangement === 'side-by-side' || (columnBoxes && columnBoxes.length >= 2)) {
    return 'side-by-side'
  }
  return 'stacked'
}

function columnBoxPx(
  columnBoxes: AvailableBox[] | undefined,
  index: number,
  fallback: TextMeasureBoxPx
): TextMeasureBoxPx {
  const col = columnBoxes?.[index]
  if (!col) {
    // Approximate equal split when side-by-side but columns were not supplied.
    return { width: Math.max(0, fallback.width / 2), height: Math.max(0, fallback.height) }
  }
  return { width: Math.max(0, col.width), height: Math.max(0, col.height) }
}

async function prefixFits(
  content: RichTextDocument,
  endAbs: number,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  measurer: TextMeasurer,
  scale: number,
  secondary: RichTextDocument | undefined,
  dualMode: DualMeasureMode,
  columnBoxes: AvailableBox[] | undefined
): Promise<boolean> {
  if (endAbs <= 0) return true
  const end = absoluteToPosition(content, endAbs)
  const prefix = extractDocumentRange(content, {
    start: { blockIndex: 0, offset: 0 },
    end
  })
  if (isEmptyContent(prefix)) return true

  if (dualMode === 'primary-only') {
    const primary = await Promise.resolve(measurer.measureTextBlock(prefix, region, boxPx, scale))
    return primary.fits
  }

  const secPrefix = sliceSecondaryForPrefix(content, secondary, endAbs)
  if (!secPrefix || isEmptyContent(secPrefix)) {
    const primary = await Promise.resolve(measurer.measureTextBlock(prefix, region, boxPx, scale))
    return primary.fits
  }

  if (dualMode === 'side-by-side') {
    const primaryBox = columnBoxPx(columnBoxes, 0, boxPx)
    const secondaryBox = columnBoxPx(columnBoxes, 1, boxPx)
    const [primary, secMeasure] = await Promise.all([
      Promise.resolve(measurer.measureTextBlock(prefix, region, primaryBox, scale)),
      Promise.resolve(measurer.measureTextBlock(secPrefix, region, secondaryBox, scale))
    ])
    return primary.fits && secMeasure.fits
  }

  // Stacked dual: primary + secondary share the region height — sum measured heights.
  const [primary, secMeasure] = await Promise.all([
    Promise.resolve(measurer.measureTextBlock(prefix, region, boxPx, scale)),
    Promise.resolve(measurer.measureTextBlock(secPrefix, region, boxPx, scale))
  ])
  const combined = (primary.measuredHeightPx ?? 0) + (secMeasure.measuredHeightPx ?? 0)
  return combined <= boxPx.height + 1e-6
}

async function findMaxFittingOffset(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  measurer: TextMeasurer,
  scale: number,
  languageTag: string | null | undefined,
  secondary: RichTextDocument | undefined,
  dualMode: DualMeasureMode,
  columnBoxes: AvailableBox[] | undefined
): Promise<number> {
  const plain = documentPlainText(content)
  const total = plain.length
  if (total === 0) return 0
  if (
    await prefixFits(
      content,
      total,
      region,
      boxPx,
      measurer,
      scale,
      secondary,
      dualMode,
      columnBoxes
    )
  ) {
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
    if (
      await prefixFits(
        content,
        abs,
        region,
        boxPx,
        measurer,
        scale,
        secondary,
        dualMode,
        columnBoxes
      )
    ) {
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

interface VerseMarker {
  verse: number
  index: number
}

function verseMarkers(plain: string): VerseMarker[] {
  const out: VerseMarker[] = []
  for (const match of plain.matchAll(/\[(\d+)\]/g)) {
    if (match.index === undefined) continue
    out.push({ verse: Number(match[1]), index: match.index })
  }
  return out
}

/** Map a primary absolute range onto secondary offsets via shared `[n]` verse markers. */
function secondaryRangeForPrimarySlice(
  primaryPlain: string,
  secondaryPlain: string,
  startAbs: number,
  endAbs: number
): { start: number; end: number } | null {
  const pri = verseMarkers(primaryPlain)
  const sec = verseMarkers(secondaryPlain)
  if (pri.length === 0 || sec.length === 0) return null

  const secByVerse = new Map(sec.map((m) => [m.verse, m.index]))
  const overlappingVerses: number[] = []
  for (let i = 0; i < pri.length; i++) {
    const marker = pri[i]!
    const verseEnd = i + 1 < pri.length ? pri[i + 1]!.index : primaryPlain.length
    if (marker.index < endAbs && verseEnd > startAbs) {
      overlappingVerses.push(marker.verse)
    }
  }
  if (overlappingVerses.length === 0) return null

  const firstVerse = overlappingVerses[0]!
  const lastVerse = overlappingVerses[overlappingVerses.length - 1]!
  const secStart = secByVerse.get(firstVerse)
  if (secStart === undefined) return null

  let secEnd = secondaryPlain.length
  const lastIdx = sec.findIndex((m) => m.verse === lastVerse)
  if (lastIdx >= 0 && lastIdx + 1 < sec.length) {
    secEnd = sec[lastIdx + 1]!.index
  }
  return { start: secStart, end: secEnd }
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

/** Prefer shared `[n]` verse boundaries; fall back to character-ratio lockstep. */
function sliceSecondaryLockstep(
  secondary: RichTextDocument | undefined,
  primaryPlain: string,
  startAbs: number,
  endAbs: number
): RichTextDocument | undefined {
  if (!secondary) return undefined
  const secPlain = documentPlainText(secondary)
  if (secPlain.length === 0) return undefined
  const mapped = secondaryRangeForPrimarySlice(primaryPlain, secPlain, startAbs, endAbs)
  if (mapped) {
    if (mapped.end <= mapped.start) return documentFromPlainText('')
    return extractDocumentRange(secondary, {
      start: absoluteToPosition(secondary, mapped.start),
      end: absoluteToPosition(secondary, mapped.end)
    })
  }
  return sliceSecondaryByRatio(secondary, primaryPlain.length, startAbs, endAbs)
}

/** Secondary prefix aligned to a primary prefix ending at `endAbs` (from start of docs). */
function sliceSecondaryForPrefix(
  primary: RichTextDocument,
  secondary: RichTextDocument | undefined,
  endAbs: number
): RichTextDocument | undefined {
  return sliceSecondaryLockstep(secondary, documentPlainText(primary), 0, endAbs)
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
  if (args.fitOverflows) {
    next.fitOverflows = true
    if (args.fitOverflowPosition) {
      next.fitOverflowPosition = args.fitOverflowPosition
    } else {
      delete next.fitOverflowPosition
    }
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
  // Keep roleContent in sync with the page body so caption/body regions do not
  // keep the full pre-pagination cue text on every page (VRS-123).
  if (base.roleContent) {
    const previousBody = base.roleContent.body ?? base.text ?? ''
    const roleContent: NonNullable<PaginateSlideBase['roleContent']> = {
      ...base.roleContent,
      body
    }
    if (
      base.roleContent.caption !== undefined &&
      (base.roleContent.caption === previousBody || base.roleContent.caption === (base.text ?? ''))
    ) {
      roleContent.caption = body
    }
    next.roleContent = roleContent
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

  // Full-box for stacked dual; narrowest column only for side-by-side primary-only fallback.
  const arrangement = slide.scripture?.arrangement
  const dualMode = resolveDualMeasureMode(secondaryContent, columnBoxes, arrangement)
  const boxPx =
    dualMode === 'side-by-side'
      ? resolveMeasureBox(box, columnBoxes)
      : { width: Math.max(0, box.width), height: Math.max(0, box.height) }
  const contentHash = hashGeneratedContent(content, {
    scripturePrimary: slide.scripture?.primary?.text,
    scriptureSecondary: slide.scripture?.secondary?.text,
    fontFamily: region.textStyle.fontFamily
  })

  const stampArgsBase = {
    sourceSlideId,
    contentHash,
    authoritativeOutputId,
    templateRevision,
    variantKey,
    fitSourceGroupId: fitSourceGroupId ?? sourceSlideId
  }

  const stampSingle = (fits: boolean, scale: number, overflowPosition?: DocumentPosition): T[] => {
    const stamped = stampPageMetadata(applyPageContent(slide, content, secondaryContent), {
      pageIndex: 0,
      pageCount: 1,
      ...stampArgsBase,
      resolvedFontScale: scale,
      fitOverflows: !fits,
      fitOverflowPosition: overflowPosition
    })
    // Preserve original id for the single-page (no split) case so continuous
    // scripture / stanza ids stay stable when content fits.
    stamped.id = slide.id || `${sourceSlideId}:p0`
    return [stamped]
  }

  // Zero / clipped box: one predictable overflow slide (no grapheme shredding).
  if (boxPx.width <= 0 || boxPx.height <= 0) {
    const scale =
      typeof resolvedScaleOverride === 'number' && resolvedScaleOverride > 0
        ? resolvedScaleOverride
        : 1
    return stampSingle(false, scale, { blockIndex: 0, offset: 0 })
  }

  let resolvedScale: number
  let initialFits: boolean
  let initialOverflow: DocumentPosition | undefined

  if (typeof resolvedScaleOverride === 'number' && resolvedScaleOverride > 0) {
    resolvedScale = resolvedScaleOverride
    initialFits = await prefixFits(
      content,
      documentPlainText(content).length,
      region,
      boxPx,
      measurer,
      resolvedScale,
      secondaryContent,
      dualMode,
      columnBoxes
    )
    initialOverflow = initialFits ? undefined : { blockIndex: 0, offset: 0 }
  } else if (dualMode === 'stacked' && secondaryContent) {
    // Group fit uses concatenated height proxy so shrink considers both texts.
    const combined = documentFromPlainText(
      `${documentPlainText(content)}\n${documentPlainText(secondaryContent)}`
    )
    const fit = await fitOrDetectOverflow({
      content: combined,
      region,
      box: boxPx,
      measurer,
      sourceGroupId: sourceSlideId
    })
    resolvedScale = fit.resolvedScale
    initialFits = await prefixFits(
      content,
      documentPlainText(content).length,
      region,
      boxPx,
      measurer,
      resolvedScale,
      secondaryContent,
      dualMode,
      columnBoxes
    )
    initialOverflow = initialFits ? undefined : fit.overflowPosition
  } else if (dualMode === 'side-by-side' && secondaryContent) {
    const primaryBox = columnBoxPx(columnBoxes, 0, boxPx)
    const secondaryBox = columnBoxPx(columnBoxes, 1, boxPx)
    const fit = await fitOrDetectOverflow({
      content: [content, secondaryContent],
      region,
      // Most constrained column wins for shared scale.
      box:
        primaryBox.width * primaryBox.height <= secondaryBox.width * secondaryBox.height
          ? primaryBox
          : secondaryBox,
      measurer,
      sourceGroupId: sourceSlideId
    })
    resolvedScale = fit.resolvedScale
    initialFits = await prefixFits(
      content,
      documentPlainText(content).length,
      region,
      boxPx,
      measurer,
      resolvedScale,
      secondaryContent,
      dualMode,
      columnBoxes
    )
    initialOverflow = initialFits ? undefined : fit.overflowPosition
  } else {
    const fit = await fitOrDetectOverflow({
      content,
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
    ...stampArgsBase,
    resolvedFontScale: resolvedScale
  }

  if (isEmptyContent(content) || initialFits) {
    return stampSingle(true, resolvedScale)
  }

  // Fixed or auto-fit still overflowing at the resolved scale → pack pages.
  const pages: T[] = []
  let remaining = content
  let remainingSecondary = secondaryContent
  const maxPages = Math.max(2, documentPlainText(content).length + 1)
  let guard = 0
  let terminalOverflow = false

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
      remainingSecondary,
      dualMode,
      columnBoxes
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
      remainingSecondary,
      dualMode,
      columnBoxes
    )
    // Forced grapheme progress that still does not fit → one overflow page (no shredding).
    const maxActuallyFits = await prefixFits(
      remaining,
      maxFit,
      region,
      boxPx,
      measurer,
      resolvedScale,
      remainingSecondary,
      dualMode,
      columnBoxes
    )
    if (!maxActuallyFits) {
      pages.push(applyPageContent(slide, remaining, remainingSecondary))
      terminalOverflow = true
      break
    }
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
    const pageSecondary = sliceSecondaryLockstep(remainingSecondary, plain, 0, breakAt)
    const restSecondary = sliceSecondaryLockstep(remainingSecondary, plain, breakAt, remainingLen)

    pages.push(applyPageContent(slide, pageDoc, pageSecondary))
    remaining = restDoc
    remainingSecondary = restSecondary
  }

  if (pages.length === 0) {
    return stampSingle(false, resolvedScale, initialOverflow)
  }

  const pageCount = pages.length
  return pages.map((page, pageIndex) =>
    stampPageMetadata(page, {
      pageIndex,
      pageCount,
      ...stampArgs,
      fitOverflows: terminalOverflow && pageIndex === pageCount - 1,
      fitOverflowPosition:
        terminalOverflow && pageIndex === pageCount - 1 ? initialOverflow : undefined
    })
  )
}
