export type SegmentGranularity = 'grapheme' | 'word' | 'sentence'

export interface TextSegment {
  segment: string
  index: number
  isWordLike?: boolean
}

const DEFAULT_FALLBACK_LOCALE = 'en'

function resolveSegmenterLocale(languageTag?: string | null): string {
  if (!languageTag) {
    return DEFAULT_FALLBACK_LOCALE
  }

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      new Intl.Segmenter(languageTag, { granularity: 'word' })
      return languageTag
    } catch {
      const base = languageTag.split('-')[0]
      try {
        new Intl.Segmenter(base, { granularity: 'word' })
        return base
      } catch {
        return DEFAULT_FALLBACK_LOCALE
      }
    }
  }

  return DEFAULT_FALLBACK_LOCALE
}

function segmentWithIntl(
  text: string,
  granularity: SegmentGranularity,
  languageTag?: string | null
): TextSegment[] {
  const locale = resolveSegmenterLocale(languageTag)
  const segmenter = new Intl.Segmenter(locale, { granularity })
  const segments: TextSegment[] = []
  let index = 0

  for (const part of segmenter.segment(text)) {
    segments.push({
      segment: part.segment,
      index,
      isWordLike: 'isWordLike' in part ? Boolean(part.isWordLike) : undefined
    })
    index += 1
  }

  return segments
}

function fallbackSegmentSentences(text: string): TextSegment[] {
  const parts = text
    .split(/(?<=[.!?…])\s+/)
    .map((segment) => segment.trim())
    .filter(Boolean)

  return parts.map((segment, index) => ({ segment, index }))
}

function fallbackSegmentWords(text: string): TextSegment[] {
  const parts = text.split(/\s+/).filter(Boolean)
  return parts.map((segment, index) => ({ segment, index, isWordLike: true }))
}

export function segmentSentences(text: string, languageTag?: string | null): TextSegment[] {
  if (!text.trim()) {
    return []
  }

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return segmentWithIntl(text, 'sentence', languageTag)
  }

  return fallbackSegmentSentences(text)
}

export function segmentWords(text: string, languageTag?: string | null): TextSegment[] {
  if (!text.trim()) {
    return []
  }

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return segmentWithIntl(text, 'word', languageTag)
  }

  return fallbackSegmentWords(text)
}

function fallbackSegmentGraphemes(text: string): TextSegment[] {
  // Prefer Intl when available; Array.from is a reasonable UTF-16 / code-point fallback.
  return Array.from(text).map((segment, index) => ({ segment, index }))
}

export function segmentGraphemes(text: string, languageTag?: string | null): TextSegment[] {
  if (!text) {
    return []
  }

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    return segmentWithIntl(text, 'grapheme', languageTag)
  }

  return fallbackSegmentGraphemes(text)
}
