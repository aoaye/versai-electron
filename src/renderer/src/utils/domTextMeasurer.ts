import type { DisplayTemplateRegion } from '@shared/displayTemplates/types'
import type { RichTextDocument, RichTextSpan, TextMark, TextStyle } from '@shared/slideDocuments'
import { absoluteToPosition, documentPlainText } from '@shared/slideDocuments'
import type { TextMeasureBoxPx, TextMeasureResult, TextMeasurer } from '@shared/textMeasurement'
import { presentationFontFacesToLoad, resolvePresentationFontFamilyCss } from './outputBranding'

export interface DomTextMeasurerOptions {
  /** Optional template revision included in the cache key (VRS-159). */
  templateRevision?: number
  /** Document to use (defaults to global document). */
  ownerDocument?: Document
  /**
   * Template reference width used by preferredSizeToCqw.
   * Design “pt” maps to CSS px as `pt × containerWidth / referenceWidth`.
   */
  referenceWidth?: number
  /**
   * Container width the compositor’s cqw units resolve against (template frame /
   * output width). Defaults to referenceWidth when omitted.
   */
  containerWidth?: number
  /**
   * Operator default presentation font id (or CSS family) used when the region
   * / spans omit `fontFamily` — must match compositor `fontClass` / `defaultPresentationFont`.
   */
  fallbackFontFamily?: string
}

/**
 * Convert design preferred/span size (authoring “pt”) to CSS px matching
 * `preferredSizeToCqw` at the given container width.
 */
export function designPtToCompositorPx(
  designPt: number,
  referenceWidth: number,
  containerWidth: number
): number {
  const ref = referenceWidth > 0 ? referenceWidth : 1920
  const container = containerWidth > 0 ? containerWidth : ref
  return designPt * (container / ref)
}

/**
 * Face names that require document.fonts confirmation (web fonts / explicit families).
 * Presentation ids resolve to Outfit / Playfair Display; system stacks contribute nothing.
 */
function collectFontFamilies(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  fallbackFontFamily: string | undefined
): string[] {
  const faces = new Set<string>()
  const add = (raw: string | undefined): void => {
    if (!raw) return
    const webFaces = presentationFontFacesToLoad(raw)
    if (webFaces.length > 0) {
      for (const face of webFaces) faces.add(face)
      return
    }
    if (raw === 'sans' || raw === 'serif' || raw === 'mono') return
    // Non-id CSS family strings (e.g. custom region fonts) still need a load wait.
    faces.add(
      raw
        .replace(/^["']+|["']+$/g, '')
        .split(',')[0]
        ?.trim() || raw
    )
  }

  const regionFamily = region.textStyle.fontFamily
  if (regionFamily) add(regionFamily)
  else add(fallbackFontFamily)

  for (const block of content.blocks) {
    for (const span of block.spans) {
      for (const mark of span.marks ?? []) {
        if (mark.type === 'fontFamily' && mark.value) add(mark.value)
      }
    }
  }
  return [...faces].sort()
}

function cssFontFamilyFor(
  font: string | undefined,
  fallbackFontFamily: string | undefined
): string {
  return resolvePresentationFontFamilyCss(font ?? fallbackFontFamily ?? 'sans')
}

function normalizeFontFamilyName(family: string): string {
  return family
    .replace(/^["']+|["']+$/g, '')
    .trim()
    .toLowerCase()
}

/**
 * Wait until document.fonts reports the listed families as loaded.
 * Returns false when fonts cannot be confirmed — callers must not cache those metrics.
 *
 * Note: `document.fonts.check()` can return true via fallback fonts even when the
 * requested family is missing, so we require a matching loaded FontFace from
 * `fonts.load()` (empty load result ⇒ unavailable).
 */
export async function waitForDocumentFonts(
  families: string[],
  ownerDocument: Document = document
): Promise<boolean> {
  const fonts = ownerDocument.fonts
  if (!fonts) return false
  if (families.length === 0) {
    await fonts.ready
    return true
  }
  try {
    for (const family of families) {
      const faces = await fonts.load(`16px "${family}"`)
      if (!faces.length) return false
      const want = normalizeFontFamilyName(family)
      const matching = [...faces].filter((face) => normalizeFontFamilyName(face.family) === want)
      if (matching.length === 0) return false
      await Promise.all(matching.map((face) => face.loaded))
      if (!matching.every((face) => face.status === 'loaded')) return false
    }
  } catch {
    return false
  }
  await fonts.ready
  return true
}

function marksToInlineStyle(
  marks: TextMark[] | undefined,
  base: TextStyle | undefined,
  preferredPt: number,
  scale: number,
  pxPerDesignPt: number,
  fallbackFontFamily: string | undefined
): string {
  const parts: string[] = []
  let fontSizePt = preferredPt * scale
  let fontFamily = base?.fontFamily
  let fontWeight = base?.bold ? '700' : undefined
  let fontStyle = base?.italic ? 'italic' : undefined
  let letterSpacing = base?.letterSpacing
  let color = base?.color

  for (const mark of marks ?? []) {
    switch (mark.type) {
      case 'fontSize':
        fontSizePt = mark.value * scale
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

  parts.push(`font-size:${fontSizePt * pxPerDesignPt}px`)
  // Always set a resolved CSS stack so measurement matches compositor fallback.
  parts.push(`font-family:${cssFontFamilyFor(fontFamily, fallbackFontFamily)}`)
  if (fontWeight) parts.push(`font-weight:${fontWeight}`)
  if (fontStyle) parts.push(`font-style:${fontStyle}`)
  if (letterSpacing !== undefined) parts.push(`letter-spacing:${letterSpacing}px`)
  if (color) parts.push(`color:${color}`)
  return parts.join(';')
}

function renderSpanHtml(
  span: RichTextSpan,
  region: DisplayTemplateRegion,
  scale: number,
  pxPerDesignPt: number,
  fallbackFontFamily: string | undefined
): string {
  const style = marksToInlineStyle(
    span.marks,
    region.textStyle,
    region.preferredSizePt,
    scale,
    pxPerDesignPt,
    fallbackFontFamily
  )
  const text = span.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return `<span style="${style}">${text}</span>`
}

function renderContentHtml(
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  scale: number,
  pxPerDesignPt: number,
  fallbackFontFamily: string | undefined
): string {
  const lineHeight = region.textStyle.lineHeight ?? 1.2
  const paragraphSpacing = region.textStyle.paragraphSpacing ?? 0
  return content.blocks
    .map((block, index) => {
      const margin = index < content.blocks.length - 1 ? `margin-bottom:${paragraphSpacing}px;` : ''
      const indent = block.indent ? `padding-left:${block.indent * 16}px;` : ''
      const align = block.align ? `text-align:${block.align};` : ''
      const spans = block.spans
        .map((span) => renderSpanHtml(span, region, scale, pxPerDesignPt, fallbackFontFamily))
        .join('')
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
  fonts: string[],
  pxPerDesignPt: number,
  fallbackFontFamily: string | undefined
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
    fonts,
    pxPerDesignPt,
    fallbackFontFamily: fallbackFontFamily ?? null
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
  const referenceWidth = options.referenceWidth ?? 1920
  const containerWidth = options.containerWidth ?? referenceWidth
  const pxPerDesignPt = designPtToCompositorPx(1, referenceWidth, containerWidth)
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

  const fallbackFontFamily = options.fallbackFontFamily

  const measure: TextMeasurer['measureTextBlock'] = async (
    content,
    region,
    boxPx,
    scale
  ): Promise<TextMeasureResult> => {
    const fonts = collectFontFamilies(content, region, fallbackFontFamily)
    const key = contentCacheKey(
      content,
      region,
      boxPx,
      scale,
      options.templateRevision,
      fonts,
      pxPerDesignPt,
      fallbackFontFamily
    )
    const cached = cache.get(key)
    if (cached) return cached

    // Font readiness is part of measurement — do not cache fallback metrics.
    const fontsReady = await waitForDocumentFonts(fonts, ownerDocument)

    // Re-check cache after await in case a concurrent call populated it.
    const afterFonts = cache.get(key)
    if (afterFonts) return afterFonts

    const root = ensureHost()
    root.style.width = `${Math.max(0, boxPx.width)}px`
    root.style.height = 'auto'
    root.style.fontFamily = cssFontFamilyFor(region.textStyle.fontFamily, fallbackFontFamily)
    root.style.fontSize = `${region.preferredSizePt * scale * pxPerDesignPt}px`
    root.style.lineHeight = String(region.textStyle.lineHeight ?? 1.2)
    root.style.color = region.textStyle.color ?? '#000'
    root.innerHTML = renderContentHtml(content, region, scale, pxPerDesignPt, fallbackFontFamily)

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
    if (fontsReady) {
      cache.set(key, result)
    }
    return result
  }

  return {
    measureTextBlock: measure,
    clearCache: () => cache.clear(),
    cacheSize: () => cache.size
  }
}
