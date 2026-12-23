import { formatCanonicalVerseId } from './retrieval/canonicalRef'
import {
  singleChapter,
  parseReference,
  splitBookAndNumbers,
  type BookResolver
} from './scriptureReference'
import { tokenizeSpokenReference, type SpokenToken } from './spokenNumbers'
import type { VerseSegment } from './types'

export type ReferenceParseErrorCode = 'empty' | 'unknown_book' | 'malformed'

export interface ReferenceParseError {
  code: ReferenceParseErrorCode
  message: string
  start: number
  end: number
}

export interface ParsedReference {
  segments: VerseSegment[]
  canonicalIds: string[]
  bookId: string | null
}

export type ReferenceParseResult =
  | { ok: true; value: ParsedReference }
  | { ok: false; error: ReferenceParseError }

const NUMBERISH =
  /^(?:\d|[ivx]|chapter|chapters|ch|verse|verses|v|vs|from|through|thru|to|unto|until|zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)/i

function leadingWhitespace(input: string): number {
  return input.length - input.trimStart().length
}

const TRAILING_REF_LOOKAHEAD =
  '(?=\\s+(?:chapter\\s+)?(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty))'

function guardedBookAlias(pattern: string, replacement: string): readonly [RegExp, string] {
  return [new RegExp(`\\b${pattern}${TRAILING_REF_LOOKAHEAD}`, 'gi'), replacement]
}

const PHONETIC_BOOK_ALIASES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bthe\s+salonians?\b/gi, 'Thessalonians'],
  [/\bthessalonian\b/gi, 'Thessalonians'],
  guardedBookAlias('file\\s+from\\s+book', 'Habakkuk'),
  guardedBookAlias('have\\s+a\\s+cook', 'Habakkuk'),
  guardedBookAlias('ha\\s+bak\\s+kuk', 'Habakkuk'),
  guardedBookAlias('romance', 'Romans'),
  guardedBookAlias('fill\\s+up\\s+beans', 'Philippians'),
  guardedBookAlias('philippine', 'Philippians'),
  guardedBookAlias('core\\s+in\\s+thians', 'Corinthians'),
  guardedBookAlias('corinthian', 'Corinthians'),
  guardedBookAlias('fill\\s+lemon', 'Philemon'),
  guardedBookAlias('feel\\s+a\\s+mon', 'Philemon'),
  guardedBookAlias('if\\s+he\\s+shuns', 'Ephesians'),
  guardedBookAlias('ephesian', 'Ephesians'),
  guardedBookAlias('gaul\\s+ations', 'Galatians'),
  guardedBookAlias('galatian', 'Galatians'),
  guardedBookAlias('colossian', 'Colossians'),
  guardedBookAlias('leave\\s+it\\s+to\\s+us', 'Leviticus'),
  guardedBookAlias('do\\s+the\\s+ron\\s+omy', 'Deuteronomy'),
  guardedBookAlias('mal\\s+a\\s+kai', 'Malachi'),
  guardedBookAlias('ze\\s+char\\s+iah', 'Zechariah'),
  guardedBookAlias('oba\\s+diah', 'Obadiah')
]

function canonicalIdsFor(
  segments: VerseSegment[],
  bookId: string | undefined,
  includeChapterStart = false
): string[] {
  if (!bookId) return []
  const ids: string[] = []
  for (const segment of segments) {
    if (segment.start == null) {
      if (includeChapterStart && segment.chapter >= 1) {
        ids.push(formatCanonicalVerseId(bookId, segment.chapter, 1))
      }
      continue
    }
    const end = segment.end ?? segment.start
    for (let verse = segment.start; verse <= end; verse += 1) {
      ids.push(formatCanonicalVerseId(bookId, segment.chapter, verse))
      if (ids.length >= 500) return ids
    }
  }
  return ids
}

function ok(
  segments: VerseSegment[],
  bookId: string | undefined,
  includeChapterStart = false
): ReferenceParseResult {
  return {
    ok: true,
    value: {
      segments,
      canonicalIds: canonicalIdsFor(segments, bookId, includeChapterStart),
      bookId: bookId ?? null
    }
  }
}

function fail(
  code: ReferenceParseErrorCode,
  message: string,
  start: number,
  end: number
): ReferenceParseResult {
  return { ok: false, error: { code, message, start, end } }
}

export function parseTypedReference(
  input: string,
  resolveBook: BookResolver
): ReferenceParseResult {
  const lead = leadingWhitespace(input)
  const trimmed = input
    .trim()
    .replace(/[.?!]+$/g, '')
    .trim()
  if (!trimmed) {
    return fail('empty', 'Reference is empty.', 0, 0)
  }

  const { bookPart, numbersPart } = splitBookAndNumbers(trimmed)
  if (!bookPart) {
    return fail('malformed', 'Reference is missing a book name.', lead, lead + trimmed.length)
  }
  const bookStart = lead + trimmed.indexOf(bookPart)
  const bookEnd = bookStart + bookPart.length
  const numbersStart = numbersPart ? lead + trimmed.lastIndexOf(numbersPart) : bookEnd
  const numbersEnd = numbersPart ? numbersStart + numbersPart.length : bookEnd

  const book = resolveBook(bookPart)
  if (!book) {
    return fail('unknown_book', `Unknown book “${bookPart}”.`, bookStart, bookEnd)
  }

  const parsed = parseReference(trimmed, resolveBook)
  if (!parsed) {
    return fail('malformed', 'Could not parse chapter and verse numbers.', numbersStart, numbersEnd)
  }
  return ok(parsed, book.bookId)
}

function restLooksLikeReference(restWords: readonly string[]): boolean {
  if (restWords.length === 0) return false
  return NUMBERISH.test(restWords[0].replace(/^[–—-]/, ''))
}

function rewriteLeadingBookOrdinal(words: readonly string[]): string[] {
  const first = words[0]?.toLowerCase()
  const map: Record<string, string> = {
    '1st': '1',
    '2nd': '2',
    '3rd': '3',
    first: '1',
    second: '2',
    third: '3',
    i: '1',
    ii: '2',
    iii: '3'
  }
  if (first && map[first] && words.length > 1) {
    return [map[first], ...words.slice(1)]
  }
  return [...words]
}

function spanForWords(
  trimmed: string,
  fromWord: number,
  wordCount: number
): { start: number; end: number } {
  if (wordCount <= 0) {
    if (fromWord <= 0) return { start: 0, end: trimmed.length }
    const afterPrior = spanForWords(trimmed, 0, fromWord)
    let start = afterPrior.end
    while (start < trimmed.length && /\s/.test(trimmed[start])) start += 1
    return { start, end: trimmed.length }
  }
  const re = /\S+/g
  let match: RegExpExecArray | null
  let index = 0
  let start = -1
  let end = -1
  while ((match = re.exec(trimmed))) {
    if (index === fromWord) start = match.index
    if (index === fromWord + wordCount - 1) {
      end = match.index + match[0].length
      break
    }
    index += 1
  }
  if (start < 0) return { start: trimmed.length, end: trimmed.length }
  if (end < 0) end = trimmed.length
  return { start, end }
}

function extractSpokenBook(
  trimmed: string,
  resolveBook: BookResolver
): {
  book: { bookNumber: number; bookName: string; bookId?: string }
  bookRaw: string
  rest: string
  bookWordCount: number
} | null {
  const original = trimmed.split(/\s+/).filter(Boolean)
  const rewritten = rewriteLeadingBookOrdinal(original)
  const candidates = [{ sequence: original, source: original }]
  if (rewritten[0] !== original[0]) {
    candidates.push({ sequence: rewritten, source: original })
  }
  for (const { sequence, source } of candidates) {
    let match: {
      book: { bookNumber: number; bookName: string; bookId?: string }
      bookRaw: string
      rest: string
      bookWordCount: number
    } | null = null
    const maxBookWords = Math.min(sequence.length, 5)
    for (let n = 1; n <= maxBookWords; n += 1) {
      const lookup = sequence
        .slice(0, n)
        .join(' ')
        .replace(/[,.;:?!]+$/g, '')
        .trim()
      const book = resolveBook(lookup)
      if (!book) continue
      const restWords = source.slice(n)
      if (restWords.length > 0 && !restLooksLikeReference(restWords)) continue
      match = {
        book,
        bookRaw: source.slice(0, n).join(' '),
        rest: restWords.join(' '),
        bookWordCount: n
      }
    }
    if (match) return match
  }
  return null
}

function tokensToNumberPart(tokens: SpokenToken[], allowTrailingOther = false): string | null {
  const out: string[] = []
  let seenChapter = false
  let emittedColon = false

  const lastOut = (): string | undefined => out[out.length - 1]

  for (const token of tokens) {
    if (token.kind === 'other') {
      if (allowTrailingOther) break
      return null
    }
    if (token.kind === 'chapter' || token.kind === 'from') continue
    if (token.kind === 'verse') {
      if (!seenChapter) return null
      if (!emittedColon) {
        out.push(':')
        emittedColon = true
      }
      continue
    }
    if (token.kind === 'range') {
      out.push('-')
      continue
    }
    if (token.kind === 'punct') {
      if (token.raw === '.' || token.raw === '?' || token.raw === '!') {
        continue
      }
      if (token.raw === ',' && !emittedColon) {
        continue
      }
      if (token.raw === ':') emittedColon = true
      if (token.raw === ';') {
        seenChapter = false
        emittedColon = false
      }
      out.push(token.raw)
      continue
    }
    if (token.kind === 'number' && token.value != null) {
      if (!seenChapter) {
        seenChapter = true
        out.push(String(token.value))
        continue
      }
      const prev = lastOut()
      if (!emittedColon && prev !== ':' && prev !== '-' && prev !== ',' && prev !== ';') {
        out.push(':')
        emittedColon = true
      } else if (emittedColon && prev !== ':' && prev !== '-' && prev !== ',' && prev !== ';') {
        out.push(',')
      }
      out.push(String(token.value))
    }
  }

  const spec = out.join('')
  return spec.length > 0 ? spec : null
}

export function parseSpokenReference(
  input: string,
  resolveBook: BookResolver
): ReferenceParseResult {
  const lead = leadingWhitespace(input)
  const trimmed = input.trim()
  if (!trimmed) {
    return fail('empty', 'Reference is empty.', 0, 0)
  }

  const extracted = extractSpokenBook(trimmed, resolveBook)
  if (!extracted) {
    const { bookPart } = splitBookAndNumbers(trimmed)
    if (!bookPart) {
      return fail('malformed', 'Reference is missing a book name.', lead, lead + trimmed.length)
    }
    const bookStart = lead + Math.max(0, trimmed.indexOf(bookPart))
    return fail(
      'unknown_book',
      `Unknown book “${bookPart || trimmed}”.`,
      bookStart,
      bookStart + (bookPart || trimmed).length
    )
  }

  const spec = tokensToNumberPart(
    tokenizeSpokenReference(
      singleChapter(extracted.book) ? extracted.rest.replace(/^verses?\s+/i, '') : extracted.rest
    )
  )
  if (!spec) {
    const restWords = extracted.rest ? extracted.rest.split(/\s+/).filter(Boolean).length : 0
    const span = spanForWords(trimmed, extracted.bookWordCount, restWords)
    return fail(
      'malformed',
      'Could not parse spoken chapter and verse numbers.',
      lead + span.start,
      lead + Math.max(span.end, span.start)
    )
  }

  const typed = `${extracted.book.bookName} ${spec}`
  const parsed = parseReference(typed, () => extracted.book)
  if (!parsed) {
    const restWords = extracted.rest ? extracted.rest.split(/\s+/).filter(Boolean).length : 0
    const span = spanForWords(trimmed, extracted.bookWordCount, restWords)
    return fail(
      'malformed',
      'Could not parse spoken chapter and verse numbers.',
      lead + span.start,
      lead + Math.max(span.end, span.start)
    )
  }
  return ok(parsed, extracted.book.bookId)
}

/**
 * Scans a full spoken utterance (with arbitrary leading/trailing prose and phonetic
 * ASR aliases) for embedded scripture references, including chapter-only mentions.
 */
export function parseEmbeddedSpokenReferences(
  input: string,
  resolveBook: BookResolver
): ParsedReference[] {
  let normalized = input.trim()
  if (!normalized) return []
  for (const [pattern, replacement] of PHONETIC_BOOK_ALIASES) {
    normalized = normalized.replace(pattern, replacement)
  }

  const words = normalized.split(/\s+/).filter(Boolean)
  const results = new Map<string, ParsedReference>()

  for (let startIdx = 0; startIdx < words.length; startIdx += 1) {
    const candidate = words.slice(startIdx).join(' ')
    const extracted = extractSpokenBook(candidate, resolveBook)
    if (!extracted) continue

    const spec = tokensToNumberPart(
      tokenizeSpokenReference(
        singleChapter(extracted.book) ? extracted.rest.replace(/^verses?\s+/i, '') : extracted.rest
      ),
      true
    )
    if (!spec) continue

    const typed = `${extracted.book.bookName} ${spec}`
    const parsed = parseReference(typed, () => extracted.book)
    if (!parsed) continue

    const ids = canonicalIdsFor(parsed, extracted.book.bookId, true)
    if (ids.length === 0) continue

    const key = (parsed.some((segment) => segment.start == null) ? 'chapter:' : '') + ids.join(',')
    // A matched numbered book owns its whole name. Do not scan "John" a
    // second time inside "1 John". Repeated mentions retain their latest order.
    startIdx += extracted.bookWordCount - 1
    results.delete(key)
    results.set(key, { segments: parsed, canonicalIds: ids, bookId: extracted.book.bookId ?? null })
  }

  return [...results.values()]
}

/** Try typed grammar first, then spoken English. Prefer spoken `malformed` over a false typed `unknown_book`. */
export function parseReferenceQuery(
  input: string,
  resolveBook: BookResolver
): ReferenceParseResult {
  const typed = parseTypedReference(input, resolveBook)
  if (typed.ok) return typed
  const spoken = parseSpokenReference(input, resolveBook)
  if (spoken.ok) return spoken
  if (!spoken.ok && spoken.error.code === 'malformed') return spoken
  return typed
}
