import type { DisplayTemplateRegion } from '@shared/displayTemplates/types'
import type { RichTextDocument, RichTextSpan, TextMark, TextStyle } from '@shared/slideDocuments'
import { absoluteToPosition, documentPlainText } from '@shared/slideDocuments'
import type { TextMeasureBoxPx, TextMeasureResult, TextMeasurer } from '@shared/textMeasurement'

export interface DomTextMeasurerOptions {
  /** Optional template revision included in the cache key (VRS-159). */
  templateRevision?: number
  /** Document to use (defaults to global document). */
  ownerDocument?: Document
}

function collectFontFamilies(content: RichTextDocument, region: DisplayTemplateRegion): string[] {
  const families = new Set<string>()
  if (region.textStyle.fontFamily) families.add(region.textStyle.fontFamily)
  for (const block of content.blocks) {
    for (const span of block.spans) {
      for (const mark of span.marks ?? []) {
        if (mark.type === 'fontFamily' && mark.value) families.add(mark.value)
      }
    }
  }
  return [...families].sort()
}

/**
 * Wait until document.fonts reports the listed families as loaded.
 * Never cache measurement results derived from fallback fonts.
 */
export async function waitForDocumentFonts(
  families: string[],
  ownerDocument: Document = document
): Promise<void> {
  const fonts = ownerDocument.fonts
  if (!fonts || families.length === 0) {
    if (fonts?.ready) await fonts.ready
    return
  }
  await Promise.all(
    families.map(async (family) => {
      try {
        await fonts.load(`16px "${family}"`)
      } catch {
        // Font may be unavailable; still wait for overall readiness below.
      }
    })
  )
  await fonts.ready
}

function marksToInlineStyle(
  marks: TextMark[] | undefined,
  base: TextStyle | undefined,
  preferredPt: number,
  scale: number
): string {
  const parts: string[] = []
  let fontSize = preferredPt * scale
  let fontFamily = base?.fontFamily
  let fontWeight = base?.bold ? '700' : undefined
  let fontStyle = base?.italic ? 'italic' : undefined
  let letterSpacing = base?.letterSpacing
  let color = base?.color

  for (const mark of marks ?? []) {
    switch (mark.type) {
      case 'fontSize':
        fontSize = mark.value * scale
        break
      case 'fontFamily':
        fontFamily = mark.value
        break
      case 'bold':
        fontWeight = '700'
        break
      case 'italic':
        fontStyle = 'italic'
        break
      case 'letterSpacing':
        letterSpacing = mark.value
        break
      case 'color':
        color = mark.value
        break
      default:
        break
    }
  }

  parts.push(`font-size:${fontSize}pt`)
  if (fontFamily) parts.push(`font-family:${JSON.stringify(fontFamily)}`)
  if (fontWeight) parts.push(`font-weight:${fontWeight}`)
  if (fontStyle) parts.push(`font-style:${fontStyle}`)
  if (letterSpacing !== undefined) parts.push(`letter-spacing:${letterSpacing}px`)
  if (color) parts.push(`color:${color}`)
  return parts.join(';')
}

function renderSpanHtml(span: RichTextSpan, region: DisplayTemplateRegion, scale: number): string {
  const style = marksToInlineStyle(span.marks, region.textStyle, region.preferredSizePt, scale)
  const text = span.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<span style="${style}">${text}</span>`
}

function renderContentHtml(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  scale: number
): string {
  const lineHeight = region.textStyle.lineHeight ?? 1.2
  const paragraphSpacing = region.textStyle.paragraphSpacing ?? 0
  return content.blocks
    .map((block, index) => {
      const margin = index < content.blocks.length - 1 ? `margin-bottom:${paragraphSpacing}px;` : ''
      const indent = block.indent ? `padding-left:${block.indent * 16}px;` : ''
      const align = block.align ? `text-align:${block.align};` : ''
      const spans = block.spans.map((span) => renderSpanHtml(span, region, scale)).join('')
      return `<div style="white-space:pre-wrap;line-height:${lineHeight};${margin}${indent}${align}">${spans}</div>`
    })
    .join('')
}

function stableHash(value: unknown): string {
  return JSON.stringify(value)
}

function contentCacheKey(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  scale: number,
  templateRevision: number | undefined,
  fonts: string[]
): string {
  return stableHash({
    content,
    region: {
      id: region.id,
      preferredSizePt: region.preferredSizePt,
      minSizePt: region.minSizePt,
      sizeMode: region.sizeMode,
      fitPriority: region.fitPriority,
      textStyle: region.textStyle,
      boxStyle: region.boxStyle,
      padding: region.padding
    },
    boxPx,
    scale,
    templateRevision: templateRevision ?? null,
    fonts
  })
}

/**
 * Renderer-only DOM TextMeasurer. Off-screen host; awaits document.fonts before caching.
 * Must never be imported from src/shared or src/main.
 */
export function createDomTextMeasurer(options: DomTextMeasurerOptions = {}): TextMeasurer & {
  clearCache: () => void
  cacheSize: () => number
} {
  const ownerDocument = options.ownerDocument ?? document
  const cache = new Map<string, TextMeasureResult>()
  let host: HTMLDivElement | null = null

  const ensureHost = (): HTMLDivElement => {
    if (host && host.isConnected) return host
    host = ownerDocument.createElement('div')
    host.setAttribute('data-versai-text-measurer', 'true')
    host.setAttribute('aria-hidden', 'true')
    Object.assign(host.style, {
      position: 'fixed',
      left: '-100000px',
      top: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      overflow: 'visible',
      margin: '0',
      padding: '0',
      border: 'none'
    })
    ownerDocument.body.appendChild(host)
    return host
  }

  const measure: TextMeasurer['measureTextBlock'] = async (
    content,
    region,
    boxPx,
    scale
  ): Promise<TextMeasureResult> => {
    const fonts = collectFontFamilies(content, region)
    const key = contentCacheKey(content, region, boxPx, scale, options.templateRevision, fonts)
    const cached = cache.get(key)
    if (cached) return cached

    // Font readiness is part of measurement — do not cache fallback metrics.
    await waitForDocumentFonts(fonts, ownerDocument)

    // Re-check cache after await in case a concurrent call populated it.
    const afterFonts = cache.get(key)
    if (afterFonts) return afterFonts

    const root = ensureHost()
    root.style.width = `${Math.max(0, boxPx.width)}px`
    root.style.height = 'auto'
    root.style.fontFamily = region.textStyle.fontFamily ?? 'sans-serif'
    root.style.fontSize = `${region.preferredSizePt * scale}pt`
    root.style.lineHeight = String(region.textStyle.lineHeight ?? 1.2)
    root.style.color = region.textStyle.color ?? '#000'
    root.innerHTML = renderContentHtml(content, region, scale)

    const measuredHeightPx = root.scrollHeight
    const fits = measuredHeightPx <= boxPx.height + 0.5
    let overflowPosition: TextMeasureResult['overflowPosition']
    if (!fits) {
      const plain = documentPlainText(content)
      const ratio = boxPx.height / Math.max(measuredHeightPx, 1)
      overflowPosition = absoluteToPosition(content, Math.floor(plain.length * ratio))
    }

    const result: TextMeasureResult = {
      fits,
      resolvedScale: scale,
      measuredHeightPx,
      ...(overflowPosition ? { overflowPosition } : {})
    }
    cache.set(key, result)
    return result
  }

  return {
    measureTextBlock: measure,
    clearCache: () => cache.clear(),
    cacheSize: () => cache.size
  }
}
