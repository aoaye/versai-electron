export interface ParsedDeckSlide {
  id: string
  text: string
  [key: string]: unknown
}

export interface ParseSlideDeckContentOptions {
  /** When slides parse empty, substitute this slide. `null` keeps an empty list (save path). */
  emptyFallback?: { id: string; text: string } | null
  /** When false, ignore a `loop` field on object payloads (MediaBrowser present). Default true. */
  readLoop?: boolean
}

export interface ParsedSlideDeckContent {
  slides: ParsedDeckSlide[]
  loop: boolean
}

/**
 * Deck JSON → slides. Per-site loop/fallback drift is preserved via options;
 * VRS-093 owns unifying those differences.
 */
export function parseSlideDeckContent(
  content: string | null | undefined,
  options?: ParseSlideDeckContentOptions
): ParsedSlideDeckContent {
  const readLoop = options?.readLoop !== false
  const emptyFallback = options?.emptyFallback ?? null
  let slides: ParsedDeckSlide[] = []
  let loop = true

  if (content) {
    try {
      const data = JSON.parse(content) as unknown
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const obj = data as { slides?: ParsedDeckSlide[]; loop?: boolean }
        slides = obj.slides || []
        if (readLoop) {
          loop = obj.loop !== undefined ? obj.loop : true
        }
      } else if (Array.isArray(data)) {
        slides = data as ParsedDeckSlide[]
      }
    } catch (e) {
      console.error('Failed to parse slide deck content:', e)
    }
  }

  if (slides.length === 0 && emptyFallback) {
    slides = [emptyFallback]
  }

  return { slides, loop }
}
