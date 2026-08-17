/**
 * Pure verse text normalisation for matching and FTS preparation.
 * Never mutates imported raw text — output goes to derived columns only.
 */

const CURLY_QUOTE_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u201F': '"',
  '\u2039': "'",
  '\u203A': "'"
}

const DASH_PATTERN = /[\u2010-\u2015\u2212]/g

/** Strip inline verse-number and footnote artifacts left by importers. */
const VERSE_ARTIFACT_PATTERN =
  /(?:\[\d+\]|\(\d+\)|\{\d+\}|(?:^|\s)\d+\.(?=\s)|\^+\d+|\*+\d+|\[\s*[a-z]\s*\]|\[\s*[a-f0-9]+\s*\])/gi

export function normalizeVerseText(raw: string): string {
  let text = raw.normalize('NFD').replace(/\p{M}/gu, '')
  text = text.toLowerCase()

  text = text.replace(/[\u2018-\u201F\u2039\u203A]/g, (char) => CURLY_QUOTE_MAP[char] ?? char)
  text = text.replace(DASH_PATTERN, '-')
  text = text.replace(VERSE_ARTIFACT_PATTERN, ' ')
  text = text.replace(/\s+/g, ' ').trim()

  return text
}

/** Prepare normalised text for downstream FTS tokenization (VRS-129). */
export function toSearchText(normalized: string): string {
  return normalized
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
