import type { DisplayTemplateRegion } from '../displayTemplates/types'
import {
  absoluteToPosition,
  blockPlainText,
  documentPlainText
} from '../slideDocuments/richText/positions'
import type { RichTextDocument } from '../slideDocuments/types'
import type { TextMeasureBoxPx, TextMeasureResult, TextMeasurer } from './types'

export interface FakeTextMeasurerPolicy {
  /**
   * Override height at a given scale. When omitted, a deterministic wrap heuristic is used
   * (proportional to preferred / span font sizes × scale).
   */
  measureHeightPx?: (
    content: RichTextDocument,
    region: DisplayTemplateRegion,
    boxPx: TextMeasureBoxPx,
    scale: number
  ) => number
  /** Average glyph width as a fraction of font size (default 0.55). */
  averageGlyphWidthFactor?: number
  /** Forced overflow position when content does not fit. */
  overflowPosition?: (
    content: RichTextDocument,
    region: DisplayTemplateRegion,
    boxPx: TextMeasureBoxPx,
    scale: number
  ) => import('../slideDocuments/richText/positions').DocumentPosition | undefined
}

function spanFontSizePt(
  span: RichTextDocument['blocks'][number]['spans'][number],
  regionPreferredPt: number,
  scale: number
): number {
  let size = regionPreferredPt
  for (const mark of span.marks ?? []) {
    if (mark.type === 'fontSize') size = mark.value
  }
  return size * scale
}

/**
 * Deterministic height from char/line heuristics with proportional mixed span sizes.
 * Scale multiplies preferred and span fontSize marks (48/24 at 0.75 → effective 36/18).
 */
export function estimateFakeHeightPx(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  scale: number,
  averageGlyphWidthFactor = 0.55
): number {
  const lineHeight = region.textStyle.lineHeight ?? 1.2
  const paragraphSpacing = region.textStyle.paragraphSpacing ?? 0
  const width = Math.max(1, boxPx.width)
  let totalHeight = 0

  content.blocks.forEach((block, blockIndex) => {
    if (blockIndex > 0) totalHeight += paragraphSpacing
    const text = blockPlainText(block)
    if (text.length === 0) {
      totalHeight += region.preferredSizePt * scale * lineHeight
      return
    }
    let lineWidthUsed = 0
    let lineMaxFont = 0
    let hasGlyph = false
    const flushLine = (): void => {
      totalHeight += Math.max(lineMaxFont, region.preferredSizePt * scale) * lineHeight
      lineWidthUsed = 0
      lineMaxFont = 0
      hasGlyph = false
    }
    for (const span of block.spans) {
      const fontPt = spanFontSizePt(span, region.preferredSizePt, scale)
      const glyphW = Math.max(0.01, fontPt * averageGlyphWidthFactor)
      for (const ch of span.text) {
        if (ch === '\n') {
          flushLine()
          continue
        }
        if (lineWidthUsed + glyphW > width && lineWidthUsed > 0) {
          flushLine()
        }
        lineWidthUsed += glyphW
        lineMaxFont = Math.max(lineMaxFont, fontPt)
        hasGlyph = true
      }
    }
    if (hasGlyph || text.length === 0) {
      totalHeight += Math.max(lineMaxFont, region.preferredSizePt * scale) * lineHeight
    }
  })

  return totalHeight
}

/** Effective point sizes after scale — for tests asserting proportional mixed sizes. */
export function effectiveSpanSizesPt(
  content: RichTextDocument,
  regionPreferredPt: number,
  scale: number
): number[] {
  const out: number[] = []
  for (const block of content.blocks) {
    for (const span of block.spans) {
      out.push(spanFontSizePt(span, regionPreferredPt, scale))
    }
  }
  return out
}

export function createFakeTextMeasurer(policy: FakeTextMeasurerPolicy = {}): TextMeasurer {
  return {
    measureTextBlock(content, region, boxPx, scale): TextMeasureResult {
      const height =
        policy.measureHeightPx?.(content, region, boxPx, scale) ??
        estimateFakeHeightPx(content, region, boxPx, scale, policy.averageGlyphWidthFactor)
      const fits = height <= boxPx.height + 0.5
      let overflowPosition = fits
        ? undefined
        : policy.overflowPosition?.(content, region, boxPx, scale)

      if (!fits && !overflowPosition) {
        const plain = documentPlainText(content)
        const ratio = boxPx.height / Math.max(height, 1)
        const abs = Math.max(0, Math.floor(plain.length * ratio))
        overflowPosition = absoluteToPosition(content, abs)
      }

      return {
        fits,
        resolvedScale: scale,
        measuredHeightPx: height,
        ...(overflowPosition ? { overflowPosition } : {})
      }
    }
  }
}
