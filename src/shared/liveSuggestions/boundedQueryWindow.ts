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
