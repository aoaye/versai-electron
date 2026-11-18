import type { BoxStyle, RichTextDocument, TextStyle } from '../types'
import { documentPlainText, scaleFontSizes } from './ops'

export interface AuthoredOverflowInput {
  content: RichTextDocument
  textStyle?: TextStyle
  boxStyle?: BoxStyle
  /** Content box width in CSS pixels (padding already subtracted). */
  contentWidthPx: number
  /** Content box height in CSS pixels (padding already subtracted). */
  contentHeightPx: number
  /** Measure rendered height at a given font scale factor (1 = authored). */
  measureHeightPx: (scale: number) => number
}

export interface AuthoredOverflowResult {
  mode: 'fixed' | 'shrink'
  /** Scale applied to authored font sizes (1 when fixed or no shrink needed). */
  scale: number
  /** Effective minimum font size floor in pt after shrink clamp. */
  resolvedMinFontSizePt: number
  overflows: boolean
  /** True when shrink hit minFontSizePt and content still overflows. */
  unresolvedOverflow: boolean
  /** Warning for fixed mode — size unchanged, no slides created. */
  warning: string | null
  /** Document with scaled fontSize marks when shrink applies; otherwise original. */
  displayDocument: RichTextDocument
  /** Display font size for inspector when element textStyle.fontSize is set. */
  resolvedFontSizePt: number | null
}

function resolvePaddingInsetsPx(padding: BoxStyle['padding']): {
  horizontal: number
  vertical: number
} {
  if (padding === undefined) return { horizontal: 0, vertical: 0 }
  if (typeof padding === 'number') {
    const twice = padding * 2
    return { horizontal: twice, vertical: twice }
  }
  return {
    horizontal: padding.left + padding.right,
    vertical: padding.top + padding.bottom
  }
}

/**
 * Authored text-box overflow: `fixed` warns without changing size or creating slides;
 * `shrink` scales proportionally down to `minFontSizePt` and reports unresolved overflow.
 */
export function resolveAuthoredTextOverflow(input: AuthoredOverflowInput): AuthoredOverflowResult {
  const mode = input.boxStyle?.overflow ?? 'fixed'
  const authoredSize = input.textStyle?.fontSize ?? 18
  const minFontSizePt = input.boxStyle?.minFontSizePt ?? 8
  const heightAt = (scale: number): number => input.measureHeightPx(scale)

  const naturalHeight = heightAt(1)
  const overflows = naturalHeight > input.contentHeightPx + 0.5

  if (mode === 'fixed') {
    return {
      mode,
      scale: 1,
      resolvedMinFontSizePt: minFontSizePt,
      overflows,
      unresolvedOverflow: overflows,
      warning: overflows
        ? 'Text overflows this box. Font size was not changed and no slides were created.'
        : null,
      displayDocument: input.content,
      resolvedFontSizePt: authoredSize
    }
  }

  if (!overflows) {
    return {
      mode,
      scale: 1,
      resolvedMinFontSizePt: minFontSizePt,
      overflows: false,
      unresolvedOverflow: false,
      warning: null,
      displayDocument: input.content,
      resolvedFontSizePt: authoredSize
    }
  }

  const minScale = Math.min(1, minFontSizePt / Math.max(authoredSize, 0.01))
  // Binary search largest scale that fits.
  let low = minScale
  let high = 1
  let best = minScale
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2
    if (heightAt(mid) <= input.contentHeightPx + 0.5) {
      best = mid
      low = mid
    } else {
      high = mid
    }
  }

  const scaled = scaleFontSizes(input.content, best)
  const stillOverflows = heightAt(best) > input.contentHeightPx + 0.5
  return {
    mode,
    scale: best,
    resolvedMinFontSizePt: minFontSizePt,
    overflows: true,
    unresolvedOverflow: stillOverflows || best <= minScale + 1e-6,
    warning: stillOverflows ? `Text still overflows after shrinking to ${minFontSizePt}pt.` : null,
    displayDocument: scaled,
    resolvedFontSizePt: authoredSize * best
  }
}

export function estimateTextHeightPx(options: {
  text: string
  fontSizePt: number
  lineHeight?: number
  contentWidthPx: number
  averageGlyphWidthFactor?: number
}): number {
  const factor = options.averageGlyphWidthFactor ?? 0.55
  const lineHeight = options.lineHeight ?? 1.2
  const charsPerLine = Math.max(
    1,
    Math.floor(options.contentWidthPx / (options.fontSizePt * factor))
  )
  const lines = options.text.split('\n').reduce((sum, line) => {
    return sum + Math.max(1, Math.ceil(Math.max(line.length, 1) / charsPerLine))
  }, 0)
  return lines * options.fontSizePt * lineHeight
}

export function measureAuthoredOverflowFromGeometry(
  content: RichTextDocument,
  textStyle: TextStyle | undefined,
  boxStyle: BoxStyle | undefined,
  contentWidthPx: number,
  contentHeightPx: number
): AuthoredOverflowResult {
  const fontSize = textStyle?.fontSize ?? 18
  const lineHeight = textStyle?.lineHeight ?? 1.2
  const padding = resolvePaddingInsetsPx(boxStyle?.padding)
  const innerWidthPx = Math.max(1, contentWidthPx - padding.horizontal)
  const innerHeightPx = Math.max(1, contentHeightPx - padding.vertical)
  return resolveAuthoredTextOverflow({
    content,
    textStyle,
    boxStyle,
    contentWidthPx: innerWidthPx,
    contentHeightPx: innerHeightPx,
    measureHeightPx: (scale) =>
      estimateTextHeightPx({
        text: documentPlainText(content),
        fontSizePt: fontSize * scale,
        lineHeight,
        contentWidthPx: innerWidthPx
      })
  })
}
