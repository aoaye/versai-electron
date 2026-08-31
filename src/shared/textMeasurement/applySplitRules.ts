import type { DisplayTemplateSplitRules } from '../displayTemplates/types'
import {
  documentFromPlainText,
  extractDocumentRange,
  documentPlainText,
  absoluteToPosition
} from '../slideDocuments/richText/ops'
import type { RichTextDocument } from '../slideDocuments/types'
import { segmentGraphemes, segmentWords } from '../textSegmenter'

export interface ApplySplitRulesOptions {
  languageTag?: string | null
  /**
   * Line-budget mode for `linesPerSlide` / `maxLines`.
   * `'newline'` (default) counts each `\n`-delimited row as one line.
   */
  lineMode?: 'newline'
}

export interface EffectiveSplitRules {
  maxCharacters?: number
  maxWords?: number
  maxLines?: number
  linesPerSlide?: number
}

/** Positive finite integers only; 0 / negative / NaN → unset. */
export function normalizeSplitRuleValue(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const n = Math.floor(value)
  return n >= 1 ? n : undefined
}

export function effectiveSplitRules(
  rules: DisplayTemplateSplitRules | undefined | null
): EffectiveSplitRules | null {
  if (!rules) return null
  const next: EffectiveSplitRules = {}
  const maxCharacters = normalizeSplitRuleValue(rules.maxCharacters)
  const maxWords = normalizeSplitRuleValue(rules.maxWords)
  const maxLines = normalizeSplitRuleValue(rules.maxLines)
  const linesPerSlide = normalizeSplitRuleValue(rules.linesPerSlide)
  if (maxCharacters !== undefined) next.maxCharacters = maxCharacters
  if (maxWords !== undefined) next.maxWords = maxWords
  if (maxLines !== undefined) next.maxLines = maxLines
  if (linesPerSlide !== undefined) next.linesPerSlide = linesPerSlide
  return Object.keys(next).length > 0 ? next : null
}

function toDocument(content: RichTextDocument | string): RichTextDocument {
  return typeof content === 'string' ? documentFromPlainText(content) : content
}

function countGraphemes(text: string, languageTag?: string | null): number {
  return segmentGraphemes(text, languageTag).length
}

function countWords(text: string, languageTag?: string | null): number {
  return segmentWords(text, languageTag).filter((part) => part.isWordLike !== false).length
}

/**
 * Count lines for `maxLines` / `linesPerSlide`.
 * `lineMode: 'newline'` (default) treats each `\n`-delimited row as one line.
 */
function countLines(
  text: string,
  lineMode: ApplySplitRulesOptions['lineMode'] = 'newline'
): number {
  if (!text) return 0
  switch (lineMode) {
    case 'newline':
    default:
      return text.split('\n').length
  }
}

function lineBudget(rules: EffectiveSplitRules): number | undefined {
  const caps = [rules.maxLines, rules.linesPerSlide].filter(
    (n): n is number => typeof n === 'number'
  )
  if (caps.length === 0) return undefined
  return Math.min(...caps)
}

function sliceSatisfies(
  slice: string,
  rules: EffectiveSplitRules,
  languageTag?: string | null,
  lineMode?: ApplySplitRulesOptions['lineMode']
): boolean {
  if (
    rules.maxCharacters !== undefined &&
    countGraphemes(slice, languageTag) > rules.maxCharacters
  ) {
    return false
  }
  if (rules.maxWords !== undefined && countWords(slice, languageTag) > rules.maxWords) {
    return false
  }
  const lines = lineBudget(rules)
  if (lines !== undefined && countLines(slice, lineMode ?? 'newline') > lines) {
    return false
  }
  return true
}

/**
 * Absolute offsets (exclusive) where a preferred break may land.
 * Order preference is applied by the packer picking the furthest valid offset.
 */
function collectPreferredBreakEnds(
  plain: string,
  start: number,
  languageTag?: string | null
): number[] {
  const region = plain.slice(start)
  if (!region) return []

  const ends = new Set<number>()

  // Line ends (after each newline-delimited line within the remaining region).
  let lineCursor = 0
  const lines = region.split('\n')
  for (let i = 0; i < lines.length; i++) {
    lineCursor += lines[i]!.length
    ends.add(start + lineCursor)
    if (i < lines.length - 1) {
      lineCursor += 1 // consume '\n' for next line start tracking only
    }
  }

  // Word ends — prefer not cutting mid-token.
  const words = segmentWords(region, languageTag)
  let abs = start
  for (const part of words) {
    abs += part.segment.length
    if (part.isWordLike !== false && part.segment.trim().length > 0) {
      ends.add(abs)
    } else if (/^\s+$/.test(part.segment)) {
      // Break before whitespace-only segments is already covered; allow break after space.
      ends.add(abs)
    }
  }

  ends.add(plain.length)
  return [...ends].filter((end) => end > start).sort((a, b) => a - b)
}

/**
 * First hard token end after `start` (word-like or grapheme cluster) used when
 * even the smallest preferred unit exceeds a budget — leave the token intact.
 */
function firstTokenEnd(plain: string, start: number, languageTag?: string | null): number {
  const region = plain.slice(start)
  if (!region) return start

  const words = segmentWords(region, languageTag)
  for (const part of words) {
    if (part.isWordLike !== false && part.segment.trim().length > 0) {
      return start + part.segment.length
    }
    // Leading whitespace: skip by taking through first non-space word below.
  }

  const graphemes = segmentGraphemes(region, languageTag)
  if (graphemes.length > 0) {
    return start + graphemes[0]!.segment.length
  }
  return plain.length
}

function skipBreakPadding(plain: string, index: number): number {
  let i = index
  while (i < plain.length && (plain[i] === '\n' || plain[i] === ' ' || plain[i] === '\t')) {
    i += 1
  }
  return i
}

/**
 * Upper-bound pre-split before VRS-120 fit / VRS-121 measurement pagination.
 * Empty / missing / invalid rules → `[content]` unchanged (identity).
 * Never splits inside a grapheme; prefers word/line boundaries over mid-word
 * character cuts. A single token longer than `maxCharacters` stays intact for
 * measurement pagination (documented in tests).
 */
export function applySplitRules(
  content: RichTextDocument | string,
  rules: DisplayTemplateSplitRules | undefined | null,
  options?: ApplySplitRulesOptions
): RichTextDocument[] {
  const doc = toDocument(content)
  const effective = effectiveSplitRules(rules)
  if (!effective) {
    return [doc]
  }

  const plain = documentPlainText(doc)
  if (!plain.trim()) {
    return []
  }

  const languageTag = options?.languageTag
  const lineMode = options?.lineMode ?? 'newline'
  const chunks: RichTextDocument[] = []
  let start = 0

  while (start < plain.length) {
    start = skipBreakPadding(plain, start)
    if (start >= plain.length) break

    const candidates = collectPreferredBreakEnds(plain, start, languageTag)
    let chosen: number | null = null

    for (const end of candidates) {
      const slice = plain.slice(start, end)
      if (!slice.trim()) continue
      if (sliceSatisfies(slice, effective, languageTag, lineMode)) {
        chosen = end
      } else if (chosen !== null) {
        break
      }
    }

    if (chosen === null) {
      // Pathological: even the first preferred unit exceeds a budget.
      // Keep the token intact rather than mid-word / mid-grapheme chopping.
      const tokenEnd = firstTokenEnd(plain, start, languageTag)
      const fallbackEnd = tokenEnd > start ? tokenEnd : plain.length
      const slice = plain.slice(start, fallbackEnd)
      if (slice.trim()) {
        chunks.push(
          extractDocumentRange(doc, {
            start: absoluteToPosition(doc, start),
            end: absoluteToPosition(doc, fallbackEnd)
          })
        )
      }
      start = skipBreakPadding(plain, fallbackEnd)
      continue
    }

    // Drop trailing whitespace/newline separators from the chunk body; the next
    // iteration skips them via skipBreakPadding.
    let end = chosen
    while (end > start && /[\s]/.test(plain[end - 1]!)) {
      end -= 1
    }
    if (end <= start) {
      end = chosen
    }

    const slice = plain.slice(start, end)
    if (slice.trim()) {
      chunks.push(
        extractDocumentRange(doc, {
          start: absoluteToPosition(doc, start),
          end: absoluteToPosition(doc, end)
        })
      )
    }
    start = skipBreakPadding(plain, Math.max(end, chosen))
  }

  return chunks.length > 0 ? chunks : []
}
