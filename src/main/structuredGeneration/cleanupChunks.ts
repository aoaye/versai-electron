import { DEFAULT_BOOK_NAMES } from '../../shared/englishBookNames'
import { parseSpokenReference } from '../../shared/referenceParser'
import { formatReference, type BookResolver } from '../../shared/scriptureReference'
import { parseEnglishNumberAt } from '../../shared/spokenNumbers'
import { validateDisplayPolishDiff } from '../../shared/transcription/transcriptPolishDiffGuard'

const MAX_WORDS = 55
const MAX_BYTES = 384
const sentenceEnd = /[\p{Sentence_Terminal}]["'\p{Pe}\p{Pf}]*$/u
const books = new Map<string, number>(DEFAULT_BOOK_NAMES.map((name, i) => [name.toLowerCase(), i]))
books.set('psalm', books.get('psalms')!)
const resolveBook: BookResolver = (name) => {
  const index = books.get(name.toLowerCase())
  return index === undefined ? null : { bookNumber: index + 1, bookName: DEFAULT_BOOK_NAMES[index] }
}

// Match whole mentions before packing prompts. Keep the raw offsets even when
// the formatted address is much shorter than the spoken version.
const bookNames = [...books.keys()]
  .map((name) =>
    name
      .replace(/^1 /, '(?:1|1st|first|i) ')
      .replace(/^2 /, '(?:2|2nd|second|ii) ')
      .replace(/^3 /, '(?:3|3rd|third|iii) ')
      .replaceAll(' ', '\\s+')
  )
  .join('|')
const bookStart = new RegExp(`^(?:${bookNames})(?= |,|$)`, 'i')
const numberPart = /^(?:\d{1,3}|[a-z]+(?:-[a-z]+)?)$/i

function numberEnd(words: string[], start: number): number {
  const parts = words.slice(start, start + 4).map((w) => w.replace(/[,.:;!?]+$/, ''))
  if (!parts.length || !numberPart.test(parts[0])) return start
  // A numbered book starts a new address, even without intervening punctuation.
  for (let offset = 0; offset < parts.length; offset++) {
    if (bookStart.test(words.slice(start + offset, start + offset + 3).join(' '))) {
      parts.length = offset
      break
    }
  }
  const parsed = parseEnglishNumberAt(parts, 0)
  return parsed && Number.isInteger(parsed.value) && parsed.value > 0 && parsed.value <= 999
    ? start + parsed.consumed
    : start
}

function mention(words: string[]): { count: number; formatted?: string } {
  const book = bookStart.exec(
    words
      .slice(0, 3)
      .join(' ')
      .replace(/^["“'(]+/, '')
  )?.[0]
  const compact = /^\d+(?:[:–—-]\d+)+[,.;!?]*$/
  let i = book ? book.split(' ').length : 0
  const chapter = /^chapter$/i.test(words[i])
  if (chapter) i++
  const start = i
  i = numberEnd(words, i)
  const chapterEnd = i
  const hasChapter = i > start
  const verse = /^verses?$/i.test(words[i])
  if (verse) {
    const end = numberEnd(words, i + 1)
    if (end === i + 1) {
      // A dangling cue must never disappear into a chapter-only address.
      if (!compact.test(words[i + 1])) return { count: i + 1 }
      i += 2
    } else i = end
  } else if (!hasChapter && compact.test(words[i])) {
    i++
  } else if (!hasChapter) {
    return { count: Math.max(1, i) }
  }
  const addressEnd = i
  if (
    /^(?:[-–—:]|through|thru|to)$/i.test(words[i]) &&
    !bookStart.test(words.slice(i + 1, i + 4).join(' '))
  ) {
    const end = numberEnd(words, i + 1)
    if (end > i + 1) i = end
  }
  const count = i
  if (!book || !hasChapter || !chapter) return { count }
  // A low cardinal followed by speech could start a numbered book, even
  // when its title is abbreviated, phonetic or mistranscribed.
  if (/^(?:one|two|three|[123])$/i.test(words[count - 1]) && words[count] !== undefined)
    return { count }
  // The search parser tolerates conversational "to" and punctuation as
  // range delimiters. Only abbreviate explicitly announced verse ranges.
  if (
    count > addressEnd &&
    (!/^verses$/i.test(words[chapterEnd]) || !/^through$/i.test(words[addressEnd]))
  )
    return { count }
  const phrase = words.slice(0, count).join(' ')
  // The shared number parser may stop at “hundred” before “and five”.
  // Keep the entire spoken wording when we cannot prove the address is complete.
  if (/\b(?:oh|zero|hundred|thousand|million)\b/i.test(phrase + ' ' + (words[count] ?? '')))
    return { count }
  // Avoid turning a prefix of a digit sequence into a definite address.
  if (
    /^(?:oh|zero|\d)/i.test(words[count] ?? '') &&
    !bookStart.test(words.slice(count, count + 3).join(' '))
  )
    return { count }
  if (numberEnd(words, count) > count) return { count }
  const match = /^(["“'(]*)(.*?)([.,!?;”"')]+)?$/.exec(phrase)
  if (!match || /[,.!?;]/.test(match[2])) return { count }
  if (/\b(?:first|second|third)\b/i.test(words.slice(book.split(' ').length, count).join(' ')))
    return { count }
  const parsed = parseSpokenReference(match[2], resolveBook)
  if (!parsed.ok || parsed.value.segments.length !== 1) return { count }
  const segment = parsed.value.segments[0]!
  // The search parser accepts shorthand and single-chapter inference.
  // Formatting may only retain explicitly supplied roles and values.
  const value = (from: number, to: number): number | undefined => {
    // A second token may start another book or instruction (“one more time”).
    if (to !== from + 1) return undefined
    const tokens = words.slice(from, to).map((w) => w.replace(/[,.:;!?]+$/, ''))
    if (
      !/^(?:[1-9]\d{0,2}|[a-z]+)$/i.test(tokens[0]) ||
      /(?:th|first|second|third)$/i.test(tokens[0])
    )
      return undefined
    const number = parseEnglishNumberAt(tokens, 0)
    return number?.consumed === tokens.length ? number.value : undefined
  }
  if (verse !== (segment.start != null) || segment.chapter !== value(start, chapterEnd))
    return { count }
  if (verse) {
    const from = chapterEnd + 1
    const compactRange = /^(\d+)[–—-](\d+)[,.;!?]*$/.exec(words[from])
    const first = compactRange ? Number(compactRange[1]) : value(from, addressEnd)
    const last = compactRange
      ? Number(compactRange[2])
      : count > addressEnd
        ? value(addressEnd + 1, count)
        : first
    if ((compactRange || count > addressEnd) && (first == null || last == null || last <= first))
      return { count }
    if (first !== segment.start || last !== (segment.end ?? segment.start)) return { count }
  }
  return { count, formatted: match[1] + formatReference(parsed.value.segments) + (match[3] ?? '') }
}

interface Chunk {
  start: number
  end: number
  formatted: string
}

function* splitChunks(text: string): Generator<Chunk> {
  // Speech engines can omit spaces after a sentence break.
  const tokens = [
    ...text.matchAll(
      /(?:[^\s\p{Sentence_Terminal}]+(?:[\p{Sentence_Terminal}]+["'\p{Pe}\p{Pf}]*)?|[\p{Sentence_Terminal}]+["'\p{Pe}\p{Pf}]*)/gu
    )
  ]
  let chunk: Chunk | undefined
  let sentences = 0
  let words = 0
  for (let i = 0; i < tokens.length; ) {
    const lookahead: string[] = []
    for (const token of tokens.slice(i, i + 20)) {
      if (token[0].length > MAX_BYTES) break
      lookahead.push(token[0])
      if (sentenceEnd.test(token[0])) break
    }
    const { count, formatted } = lookahead.length
      ? mention(lookahead)
      : { count: 1, formatted: undefined }
    const start = tokens[i].index!
    const last = tokens[i + count - 1]
    const end = last.index! + last[0].length
    const unit = formatted ?? text.slice(start, end)
    const combined = chunk ? chunk.formatted + text.slice(chunk.end, start) + unit : unit
    if (
      chunk &&
      (words + count > MAX_WORDS || sentences >= 3 || Buffer.byteLength(combined) > MAX_BYTES)
    ) {
      yield chunk
      chunk = undefined
      sentences = words = 0
    }
    chunk = { start: chunk?.start ?? start, end, formatted: chunk ? combined : unit }
    words += count
    if (sentenceEnd.test(unit)) sentences++
    i += count
  }
  if (chunk) yield chunk
}

// Protect the entire interior of numbered speech, including unfamiliar
// abbreviations, verse suffixes and connectors across prompt boundaries.
// Permit capitalization and terminal sentence punctuation in these segments.
function addressSyntax(text: string): string {
  const lower = text.toLowerCase()
  if (
    !/\p{N}|\b(?:chapters?|verses?|hundred|thousand|million)\b/u.test(lower) &&
    !lower.match(/[a-z]+/g)?.some((word) => parseEnglishNumberAt([word], 0))
  )
    return ''
  return lower.trim().replace(/[\p{Sentence_Terminal}]$/u, '')
}

// A saved ASR delta may stop halfway through a citation. Do not abbreviate
// or punctuate that row, even when the next delta starts with a book title
// or an unrecognizable fragment. Keep row identities and timings intact.
export function preserveDelta(text: string, next: string | undefined): boolean {
  if (next === undefined || sentenceEnd.test(text.trimEnd())) return false
  if (addressSyntax(text)) return true
  const last = text
    .toLowerCase()
    .match(/[a-z]+/g)
    ?.at(-1)
  if (last && (books.has(last) || /^(?:i|ii|iii|v|vs|ch)$/.test(last))) return true
  const first = next.trimStart().split(/\s+/, 1)[0]
  return Boolean(addressSyntax(first))
}

function safeCleanup(source: string, candidate: string): boolean {
  const ratio = candidate.split(/\s+/).length / source.split(/\s+/).length
  if (!candidate || ratio < 0.75 || ratio > 1.2 || /[<>#*`{}]|[.!?,]{4}/.test(candidate))
    return false
  // Apply the shared word and numeric conservation guard after deterministic
  // formatting. Permit filler deletion, never insertion or paraphrasing.
  const before = source.toLowerCase()
  const after = candidate.toLowerCase()
  if (addressSyntax(before) !== addressSyntax(after)) return false
  return (
    validateDisplayPolishDiff(before, after).ok ||
    validateDisplayPolishDiff(before.replace(/\b(?:um+|uh+|erm+)\b,?/g, ''), after).ok
  )
}

export async function cleanupSegment(
  text: string,
  complete: (formatted: string) => Promise<string>
): Promise<{ text: string; rejected: number; chunks: number }> {
  let chunks = 0
  let rejected = 0
  let offset = 0
  let result = ''
  let expected = ''
  for (const { start, end, formatted } of splitChunks(text)) {
    chunks++
    const gap = text.slice(offset, start)
    result += gap
    expected += gap
    const candidate =
      Buffer.byteLength(formatted) <= MAX_BYTES ? (await complete(formatted)).trim() : ''
    if (safeCleanup(formatted, candidate)) {
      result += candidate
      expected += formatted
    } else {
      result += text.slice(start, end)
      expected += text.slice(start, end)
      rejected++
    }
    offset = end
  }
  if (chunks > 1 && addressSyntax(expected) !== addressSyntax(result))
    return { text, rejected: chunks, chunks }
  return { text: result + text.slice(offset), rejected, chunks }
}
