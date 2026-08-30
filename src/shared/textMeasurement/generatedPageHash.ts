import { documentPlainText } from '../slideDocuments/richText/positions'
import type { RichTextDocument } from '../slideDocuments/types'
import type { DisplayOutputId } from '../displayTemplates/types'

/** Stable FNV-1a 32-bit hex of a string (process-neutral, no crypto dependency). */
export function hashStringFnv1a(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/**
 * Content hash over plain text + structural marks. Used to detect stale generated pages.
 */
export function hashGeneratedContent(
  content: RichTextDocument,
  extras?: {
    scripturePrimary?: string
    scriptureSecondary?: string
    fontFamily?: string
  }
): string {
  const markParts: string[] = []
  for (const block of content.blocks) {
    markParts.push(block.type)
    for (const span of block.spans) {
      markParts.push(span.text)
      for (const mark of span.marks ?? []) {
        markParts.push(JSON.stringify(mark))
      }
    }
  }
  const payload = [
    documentPlainText(content),
    markParts.join('\u001f'),
    extras?.scripturePrimary ?? '',
    extras?.scriptureSecondary ?? '',
    extras?.fontFamily ?? ''
  ].join('\u0000')
  return hashStringFnv1a(payload)
}

export interface GeneratedPageIdentity {
  contentHash: string
  templateRevision: number
  variantKey?: string
  authoritativeOutputId: DisplayOutputId
  /** Optional font identity included in invalidation checks. */
  fontHash?: string
}

/**
 * True when stored page metadata no longer matches the current content/template identity.
 */
export function isGeneratedPageStale(
  page: Partial<GeneratedPageIdentity> & { contentHash?: string },
  current: GeneratedPageIdentity
): boolean {
  if (page.contentHash !== current.contentHash) return true
  if (page.templateRevision !== current.templateRevision) return true
  if ((page.variantKey ?? '') !== (current.variantKey ?? '')) return true
  if (page.authoritativeOutputId !== current.authoritativeOutputId) return true
  if (
    current.fontHash !== undefined &&
    page.fontHash !== undefined &&
    page.fontHash !== current.fontHash
  ) {
    return true
  }
  return false
}

/**
 * Shared page count for a generated source group: max `pageCount` among matching slides,
 * or the number of slides sharing `sourceSlideId`.
 */
export function authorityPageCountFromSlides(
  slides: ReadonlyArray<{
    sourceSlideId?: string
    pageCount?: number
    pageIndex?: number
  }>,
  sourceSlideId?: string
): number {
  const relevant = sourceSlideId
    ? slides.filter((s) => s.sourceSlideId === sourceSlideId)
    : slides.filter((s) => typeof s.pageCount === 'number' || typeof s.sourceSlideId === 'string')
  if (relevant.length === 0) return slides.length > 0 ? 1 : 0
  let max = 0
  for (const slide of relevant) {
    if (typeof slide.pageCount === 'number') max = Math.max(max, slide.pageCount)
  }
  if (max > 0) return max
  return relevant.length
}
