import type { ProjectSlide } from '../../../shared/types'
import {
  parseNativeDeckDocument,
  projectNativeDeckForPresentation,
  type CompatibilityResult,
  type NativeDeckDocument
} from '../../../shared/slideDocuments'

export interface ParseSlideDeckContentOptions {
  /** When slides parse empty, substitute this slide. `null` keeps an empty list (save path). */
  emptyFallback?: Pick<ProjectSlide, 'id' | 'text'> | null
  /** When false, ignore a `loop` field on object payloads (MediaBrowser present). Default true. */
  readLoop?: boolean
}

export interface ParsedSlideDeckContent {
  slides: ProjectSlide[]
  loop: boolean
  document?: NativeDeckDocument
  compatibility?: CompatibilityResult<NativeDeckDocument>
}

/**
 * Deck JSON → slides. Per-site loop/fallback drift is preserved via options
 * and is not unified here.
 */
export function parseSlideDeckContent(
  content: string | null | undefined,
  options?: ParseSlideDeckContentOptions
): ParsedSlideDeckContent {
  const readLoop = options?.readLoop !== false
  const emptyFallback = options?.emptyFallback ?? null
  let slides: ProjectSlide[] = []
  let loop = true
  let document: NativeDeckDocument | undefined
  let compatibility: CompatibilityResult<NativeDeckDocument> | undefined

  if (content) {
    try {
      const data = JSON.parse(content) as unknown
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const obj = data as { loop?: unknown }
        if (readLoop) {
          loop = typeof obj.loop === 'boolean' ? obj.loop : true
        }
      }
      compatibility = parseNativeDeckDocument(data)
      if (compatibility.ok) {
        document = compatibility.value
        slides = projectNativeDeckForPresentation(document)
      }
    } catch (e) {
      console.error('Failed to parse slide deck content:', e)
      compatibility = {
        ok: false,
        code: 'malformed',
        message: 'Slide deck content is not valid JSON.'
      }
    }
  }

  if (slides.length === 0 && emptyFallback && compatibility?.ok !== false) {
    slides = [emptyFallback]
  }

  return {
    slides,
    loop,
    ...(document ? { document } : {}),
    ...(compatibility ? { compatibility } : {})
  }
}
