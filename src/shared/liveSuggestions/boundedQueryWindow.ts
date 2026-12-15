import { segmentSentences } from '../textSegmenter'
import type { SearchTriggerTruncationReason } from './types'

export interface BoundedQueryWindowInput {
  committed: string
  provisional: string
  queryOriginCommittedLength: number
  maxQueryWords: number
  maxQueryChars: number
}

export interface BoundedQueryWindowResult {
  queryText: string
  queryWordCount: number
  queryCharCount: number
  queryOriginCommittedLength: number
  committedQueryStartOffset: number
  truncationReason: SearchTriggerTruncationReason
}

function splitWords(text: string): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  return trimmed.split(/\s+/).filter(Boolean)
}

/**
 * Builds a retrieval query from the recent committed slice plus provisional tail,
 * capped by word and character limits from the end of the span.
 */
export function buildBoundedQueryWindow(input: BoundedQueryWindowInput): BoundedQueryWindowResult {
  const origin = Math.min(Math.max(0, input.queryOriginCommittedLength), input.committed.length)
  const committedSlice = input.committed.slice(origin)
  const candidate = [committedSlice, input.provisional].filter(Boolean).join(' ').trim()

  if (!candidate) {
    return {
      queryText: '',
      queryWordCount: 0,
      queryCharCount: 0,
      queryOriginCommittedLength: origin,
      committedQueryStartOffset: origin,
      truncationReason: 'none'
    }
  }

  let words = splitWords(candidate)
  let truncationReason: SearchTriggerTruncationReason = 'none'

  if (words.length > input.maxQueryWords) {
    words = words.slice(-input.maxQueryWords)
    truncationReason = 'max_words'
  }

  let queryText = words.join(' ')
  if (queryText.length > input.maxQueryChars) {
    queryText = queryText.slice(-input.maxQueryChars).trim()
    const leadingPartial = queryText.indexOf(' ')
    if (leadingPartial > 0) {
      queryText = queryText.slice(leadingPartial + 1).trim()
    }
    truncationReason = 'max_chars'
  }

  const fullCommittedWords = splitWords(input.committed)
  const queryWords = splitWords(queryText)
  let committedQueryStartOffset = origin
  if (queryWords.length > 0 && fullCommittedWords.length > 0) {
    const firstWord = queryWords[0]!
    for (let index = fullCommittedWords.length - queryWords.length; index >= 0; index -= 1) {
      if (fullCommittedWords[index] === firstWord) {
        const slice = fullCommittedWords.slice(index, index + queryWords.length).join(' ')
        if (slice === queryWords.join(' ')) {
          committedQueryStartOffset = indexWordsToCharOffset(input.committed, index)
          break
        }
      }
    }
  }

  return {
    queryText,
    queryWordCount: splitWords(queryText).length,
    queryCharCount: queryText.length,
    queryOriginCommittedLength: origin,
    committedQueryStartOffset,
    truncationReason
  }
}

function indexWordsToCharOffset(text: string, wordIndex: number): number {
  if (wordIndex <= 0) return 0
  const words = splitWords(text)
  if (wordIndex >= words.length) return text.length
  let seen = 0
  let offset = 0
  while (offset < text.length && seen < wordIndex) {
    while (offset < text.length && /\s/.test(text[offset]!)) offset += 1
    while (offset < text.length && !/\s/.test(text[offset]!)) offset += 1
    seen += 1
  }
  return offset
}

export interface SegmentSubQueriesOptions {
  maxQueryWords: number
  maxQueryChars: number
  maxClauseWords?: number
  maxClauseChars?: number
  maxSubQueries?: number
  hasReferenceCue?: (text: string) => boolean
}

const CLAUSE_SPLIT_RE = /\s*(?:;\s+|,\s+(?:and|but|then|for)\s+)/i
const ABBREVIATED_CITATION_END_RE =
  /\b(?:gen|ex|exod|lev|num|deut|josh|judg|sam|kgs|chr|neh|esth|ps|psa|prov|eccl|isa|jer|lam|ezek|dan|hos|obad|mic|nah|hab|zeph|hag|zech|mal|matt|mk|lk|jn|rom|cor|gal|eph|phil|col|thess|tim|tit|phlm|heb|jas|pet|rev|ch|v|vs)\.\s*$/i
const NUMBERISH_START_RE =
  /^(?:chapter|chapters|ch|verse|verses|vs?\.?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|\d+)\b/i

export function mergeAbbreviatedSentences(segments: string[]): string[] {
  const merged: string[] = []
  for (const seg of segments) {
    if (
      merged.length > 0 &&
      ABBREVIATED_CITATION_END_RE.test(merged[merged.length - 1]!) &&
      /^\d+/.test(seg)
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]!} ${seg}`.trim()
    } else {
      merged.push(seg)
    }
  }
  return merged
}

function splitSafeClauses(sentence: string, splitLowercasePeriods = false): string[] {
  const periodParts = splitLowercasePeriods
    ? sentence
        .split(/(?<=\d)\.\s+(?=[a-z]{2,}\b)/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [sentence]
  const result: string[] = []
  for (const part of periodParts) {
    let start = 0
    const globalRe = new RegExp(CLAUSE_SPLIT_RE.source, 'gi')
    let match: RegExpExecArray | null
    while ((match = globalRe.exec(part)) !== null) {
      const left = part.slice(start, match.index).trim()
      const right = part.slice(match.index + match[0].length).trim()
      if (splitWords(left).length >= 4 && right.length > 0 && !NUMBERISH_START_RE.test(right)) {
        result.push(left)
        start = match.index + match[0].length
      }
    }
    const tail = part.slice(start).trim()
    if (tail) result.push(tail)
  }
  return result.length > 0 ? result : [sentence.trim()]
}

function splitOverlappingWordWindows(
  text: string,
  maxQueryWords: number,
  maxQueryChars: number
): string[] {
  const words = splitWords(text)
  if (words.length === 0) return []
  const windowSize = Math.max(1, Math.min(maxQueryWords, 32))
  const overlap = Math.min(8, Math.floor(windowSize / 3))
  const windows: string[] = []
  let i = 0
  while (i < words.length) {
    let chunkWords = words.slice(i, i + windowSize)
    let chunk = chunkWords.join(' ')
    while (chunk.length > maxQueryChars && chunkWords.length > 1) {
      chunkWords = chunkWords.slice(0, chunkWords.length - 1)
      chunk = chunkWords.join(' ')
    }
    if (chunk.length > maxQueryChars) {
      chunk = chunk.slice(0, maxQueryChars).trim()
    }
    if (chunk) windows.push(chunk)
    const emittedCount = Math.max(1, chunkWords.length)
    if (i + emittedCount >= words.length) break
    i += Math.max(1, emittedCount - Math.min(overlap, emittedCount - 1))
  }
  return windows
}

/**
 * Splits a multi-sentence or oversized live transcript span into bounded sub-queries
 * so earlier scripture references and semantic clauses are never dropped by tail slicing.
 */
export function buildSegmentSubQueries(text: string, options: SegmentSubQueriesOptions): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []

  const maxClauseWords = Math.min(
    Math.max(4, options.maxClauseWords ?? 24),
    Math.max(1, options.maxQueryWords)
  )
  const maxClauseChars = Math.min(
    Math.max(40, options.maxClauseChars ?? 220),
    Math.max(1, options.maxQueryChars)
  )
  const maxSubQueries = Math.max(1, options.maxSubQueries ?? 6)
  const hasRef = options.hasReferenceCue

  const rawSentences = mergeAbbreviatedSentences(
    segmentSentences(trimmed)
      .map((s) => s.segment.trim())
      .filter(Boolean)
  )
  const sentences = rawSentences.length > 0 ? rawSentences : [trimmed]

  const clauses: string[] = []
  for (const sentence of sentences) {
    const words = splitWords(sentence)
    const sentenceHasRef = Boolean(hasRef?.(sentence))
    const shouldSplitClauses =
      words.length > maxClauseWords || sentence.length > maxClauseChars || sentenceHasRef
    const parts = shouldSplitClauses ? splitSafeClauses(sentence, sentenceHasRef) : [sentence]
    for (const part of parts) {
      if (splitWords(part).length > options.maxQueryWords || part.length > options.maxQueryChars) {
        clauses.push(
          ...splitOverlappingWordWindows(part, options.maxQueryWords, options.maxQueryChars)
        )
      } else if (part) {
        clauses.push(part)
      }
    }
  }

  const coalesced: string[] = []
  for (const clause of clauses) {
    if (coalesced.length === 0) {
      coalesced.push(clause)
      continue
    }
    const prev = coalesced[coalesced.length - 1]!
    const combined = `${prev} ${clause}`.trim()
    const prevIsRef = Boolean(hasRef?.(prev))
    const currIsRef = Boolean(hasRef?.(clause))
    const isolateRefFromSemantic =
      (prevIsRef && !currIsRef && splitWords(clause).length >= 4) ||
      (!prevIsRef && currIsRef && splitWords(prev).length >= 4)
    if (
      !isolateRefFromSemantic &&
      splitWords(combined).length <= maxClauseWords &&
      combined.length <= maxClauseChars
    ) {
      coalesced[coalesced.length - 1] = combined
    } else {
      coalesced.push(clause)
    }
  }

  const deduped: string[] = []
  const seen = new Set<string>()
  for (const q of coalesced) {
    if (!seen.has(q)) {
      seen.add(q)
      deduped.push(q)
    }
  }

  if (deduped.length <= maxSubQueries) {
    return deduped
  }

  // Keep reference-bearing clauses first, then retain the newest semantic clauses, preserving order.
  const kept = new Set<number>()
  for (let i = 0; i < deduped.length && kept.size < maxSubQueries; i += 1) {
    if (hasRef?.(deduped[i]!)) kept.add(i)
  }
  for (let i = deduped.length - 1; i >= 0 && kept.size < maxSubQueries; i -= 1) {
    kept.add(i)
  }
  return deduped.filter((_, i) => kept.has(i))
}
