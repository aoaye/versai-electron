import { normalizeLyricMatchingText } from '../normalizeLyricLine'
import { segmentWords } from '../../textSegmenter'

const DEFAULT_FILLERS = new Set(['uh', 'um', 'ah', 'er', 'hmm', 'like', 'youknow', "y'know"])

export interface NormalizedMatchText {
  /** Normalized full string (fillers optionally removed). */
  text: string
  tokens: string[]
}

/**
 * Normalize transcript or lyric text for matching without mutating display text.
 */
export function normalizeMatchText(
  text: string,
  options?: {
    languageTag?: string | null
    stripFillers?: boolean
    maxTokens?: number
  }
): NormalizedMatchText {
  const base = normalizeLyricMatchingText(text)
  if (!base) return { text: '', tokens: [] }

  const languageTag = options?.languageTag ?? null
  let tokens = segmentWords(base, languageTag)
    .filter((part) => part.isWordLike !== false)
    .map((part) => part.segment.toLowerCase())
    .filter(Boolean)

  if (options?.stripFillers) {
    tokens = tokens.filter((token) => !DEFAULT_FILLERS.has(token.replace(/'/g, '')))
  }

  const maxTokens = options?.maxTokens
  if (maxTokens !== undefined && tokens.length > maxTokens) {
    tokens = tokens.slice(-maxTokens)
  }

  return { text: tokens.join(' '), tokens }
}
