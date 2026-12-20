import { normalizeBookAlias } from './bookAliasNormalization'
import type {
  ProjectItem,
  ScriptureBookInfo,
  ScriptureSelection,
  VerseAnchor,
  VerseSegment
} from './types'

export type BookResolver = (
  bookPart: string
) => { bookNumber: number; bookName: string; bookId?: string } | null

export interface PointerMods {
  shift: boolean
  ctrl: boolean
}

function verseStart(segment: VerseSegment): number {
  return segment.start ?? 1
}

function verseEnd(segment: VerseSegment): number {
  return segment.end ?? segment.start ?? Number.POSITIVE_INFINITY
}

function isWholeChapter(segment: VerseSegment): boolean {
  return segment.start === undefined && segment.end === undefined
}

function sameChapter(a: VerseSegment, b: VerseSegment): boolean {
  return a.bookNumber === b.bookNumber && a.chapter === b.chapter
}

function compareSegments(a: VerseSegment, b: VerseSegment): number {
  if (a.bookNumber !== b.bookNumber) return a.bookNumber - b.bookNumber
  if (a.chapter !== b.chapter) return a.chapter - b.chapter
  if (isWholeChapter(a) !== isWholeChapter(b)) return isWholeChapter(a) ? -1 : 1
  return verseStart(a) - verseStart(b)
}

function mergePair(a: VerseSegment, b: VerseSegment): VerseSegment | null {
  if (!sameChapter(a, b)) return null
  if (isWholeChapter(a) || isWholeChapter(b)) {
    return { bookNumber: a.bookNumber, bookName: a.bookName, chapter: a.chapter }
  }
  const a0 = verseStart(a)
  const a1 = verseEnd(a)
  const b0 = verseStart(b)
  const b1 = verseEnd(b)
  if (a1 + 1 < b0 || b1 + 1 < a0) return null
  return {
    bookNumber: a.bookNumber,
    bookName: a.bookName,
    chapter: a.chapter,
    start: Math.min(a0, b0),
    end: Math.max(a1, b1)
  }
}

export function normalizeSegments(segments: VerseSegment[]): VerseSegment[] {
  const cleaned: VerseSegment[] = []
  for (const raw of segments) {
    if (!Number.isFinite(raw.bookNumber) || !Number.isFinite(raw.chapter) || raw.chapter < 1) {
      continue
    }
    if (isWholeChapter(raw)) {
      cleaned.push({
        bookNumber: raw.bookNumber,
        bookName: raw.bookName,
        chapter: raw.chapter
      })
      continue
    }
    const start = raw.start ?? raw.end
    const end = raw.end ?? raw.start
    if (start === undefined || end === undefined) continue
    if (end < start || start < 1) continue
    cleaned.push({
      bookNumber: raw.bookNumber,
      bookName: raw.bookName,
      chapter: raw.chapter,
      start,
      end
    })
  }
  cleaned.sort(compareSegments)
  const merged: VerseSegment[] = []
  for (const next of cleaned) {
    const prev = merged[merged.length - 1]
    if (!prev) {
      merged.push(next)
      continue
    }
    const joined = mergePair(prev, next)
    if (joined) merged[merged.length - 1] = joined
    else merged.push(next)
  }
  return merged
}

export function isVerseSelected(
  segments: VerseSegment[],
  bookNumber: number,
  chapter: number,
  verse: number
): boolean {
  return segments.some((segment) => {
    if (segment.bookNumber !== bookNumber || segment.chapter !== chapter) return false
    if (isWholeChapter(segment)) return true
    return verse >= verseStart(segment) && verse <= verseEnd(segment)
  })
}

export function toggleVerse(
  segments: VerseSegment[],
  bookNumber: number,
  bookName: string,
  chapter: number,
  verse: number,
  chapterVerseCount?: number
): VerseSegment[] {
  const next: VerseSegment[] = []
  let removed = false
  for (const segment of segments) {
    if (segment.bookNumber !== bookNumber || segment.chapter !== chapter) {
      next.push(segment)
      continue
    }
    if (isWholeChapter(segment)) {
      removed = true
      const end = chapterVerseCount != null && chapterVerseCount >= 1 ? chapterVerseCount : null
      if (end != null) {
        if (verse > 1) {
          next.push({ bookNumber, bookName, chapter, start: 1, end: verse - 1 })
        }
        if (verse < end) {
          next.push({ bookNumber, bookName, chapter, start: verse + 1, end })
        }
      }
      continue
    }
    const start = verseStart(segment)
    const end = verseEnd(segment)
    if (verse < start || verse > end) {
      next.push(segment)
      continue
    }
    removed = true
    if (start < verse) {
      next.push({ bookNumber, bookName, chapter, start, end: verse - 1 })
    }
    if (verse < end) {
      next.push({ bookNumber, bookName, chapter, start: verse + 1, end })
    }
  }
  if (!removed) {
    next.push({ bookNumber, bookName, chapter, start: verse, end: verse })
  }
  return normalizeSegments(next)
}

export function addRange(
  segments: VerseSegment[],
  bookNumber: number,
  bookName: string,
  chapter: number,
  start: number,
  end: number
): VerseSegment[] {
  const lo = Math.min(start, end)
  const hi = Math.max(start, end)
  return normalizeSegments([...segments, { bookNumber, bookName, chapter, start: lo, end: hi }])
}

export function replaceWithRange(
  bookNumber: number,
  bookName: string,
  chapter: number,
  start: number,
  end: number
): VerseSegment[] {
  return addRange([], bookNumber, bookName, chapter, start, end)
}

export type OrderedVerseRef = { chapter: number; verse: number }

export function compareVerseAddress(a: OrderedVerseRef, b: OrderedVerseRef): number {
  if (a.chapter !== b.chapter) return a.chapter - b.chapter
  return a.verse - b.verse
}

export function segmentsFromOrderedRange(
  bookNumber: number,
  bookName: string,
  ordered: readonly OrderedVerseRef[],
  from: OrderedVerseRef,
  to: OrderedVerseRef
): VerseSegment[] {
  const lo = compareVerseAddress(from, to) <= 0 ? from : to
  const hi = compareVerseAddress(from, to) <= 0 ? to : from
  const included = ordered.filter(
    (entry) => compareVerseAddress(entry, lo) >= 0 && compareVerseAddress(entry, hi) <= 0
  )
  const byChapter = new Map<number, { start: number; end: number }>()
  for (const entry of included) {
    const current = byChapter.get(entry.chapter)
    if (!current) {
      byChapter.set(entry.chapter, { start: entry.verse, end: entry.verse })
      continue
    }
    current.end = entry.verse
  }
  return normalizeSegments(
    [...byChapter.entries()].map(([chapter, range]) => ({
      bookNumber,
      bookName,
      chapter,
      start: range.start,
      end: range.end
    }))
  )
}

export function expandWholeChapter(
  segments: VerseSegment[],
  bookNumber: number,
  bookName: string,
  chapter: number,
  verseCount: number
): VerseSegment[] {
  if (verseCount < 1) return normalizeSegments(segments)
  return normalizeSegments(
    segments.map((segment) => {
      if (
        segment.bookNumber !== bookNumber ||
        segment.chapter !== chapter ||
        segment.start !== undefined ||
        segment.end !== undefined
      ) {
        return segment
      }
      return { bookNumber, bookName, chapter, start: 1, end: verseCount }
    })
  )
}

export function applyPointerGesture(
  segments: VerseSegment[],
  anchor: VerseAnchor | null,
  bookNumber: number,
  bookName: string,
  chapter: number,
  verse: number,
  mods: PointerMods,
  orderedVerses?: readonly OrderedVerseRef[]
): { segments: VerseSegment[]; anchor: VerseAnchor } {
  const nextAnchor: VerseAnchor = { bookNumber, chapter, verse }
  const focus: OrderedVerseRef = { chapter, verse }
  const crossChapter =
    Boolean(orderedVerses?.length) &&
    Boolean(anchor) &&
    anchor!.bookNumber === bookNumber &&
    anchor!.chapter !== chapter

  if (mods.shift && mods.ctrl && crossChapter && anchor && orderedVerses) {
    return {
      segments: normalizeSegments([
        ...segments,
        ...segmentsFromOrderedRange(bookNumber, bookName, orderedVerses, anchor, focus)
      ]),
      anchor: nextAnchor
    }
  }
  if (
    mods.shift &&
    mods.ctrl &&
    anchor &&
    anchor.bookNumber === bookNumber &&
    anchor.chapter === chapter
  ) {
    return {
      segments: addRange(segments, bookNumber, bookName, chapter, anchor.verse, verse),
      anchor: nextAnchor
    }
  }
  if (mods.shift && crossChapter && anchor && orderedVerses) {
    const spanned = new Set(
      segmentsFromOrderedRange(bookNumber, bookName, orderedVerses, anchor, focus).map(
        (segment) => segment.chapter
      )
    )
    const others = segments.filter(
      (segment) => segment.bookNumber !== bookNumber || !spanned.has(segment.chapter)
    )
    return {
      segments: normalizeSegments([
        ...others,
        ...segmentsFromOrderedRange(bookNumber, bookName, orderedVerses, anchor, focus)
      ]),
      anchor
    }
  }
  if (mods.shift && anchor && anchor.bookNumber === bookNumber && anchor.chapter === chapter) {
    const others = segments.filter(
      (segment) => segment.bookNumber !== bookNumber || segment.chapter !== chapter
    )
    return {
      segments: normalizeSegments([
        ...others,
        ...replaceWithRange(bookNumber, bookName, chapter, anchor.verse, verse)
      ]),
      anchor
    }
  }
  if (mods.ctrl) {
    return {
      segments: toggleVerse(segments, bookNumber, bookName, chapter, verse),
      anchor: nextAnchor
    }
  }
  return {
    segments: replaceWithRange(bookNumber, bookName, chapter, verse, verse),
    anchor: nextAnchor
  }
}

export function selectionCursorsFromSegments(
  segments: VerseSegment[],
  fallbackEnd?: number
): { anchor: VerseAnchor | null; focus: VerseAnchor | null } {
  const normalized = normalizeSegments(segments)
  const first = normalized[0]
  if (!first) return { anchor: null, focus: null }
  const last = normalized[normalized.length - 1]
  const start = first.start ?? 1
  const end = last.end ?? last.start ?? fallbackEnd ?? start
  return {
    anchor: { bookNumber: first.bookNumber, chapter: first.chapter, verse: start },
    focus: {
      bookNumber: last.bookNumber,
      chapter: last.chapter,
      verse: Number.isFinite(end) ? end : start
    }
  }
}

export function formatVerseSpec(segments: VerseSegment[]): string {
  return segments
    .map((segment) => {
      if (isWholeChapter(segment) || segment.start === undefined) return ''
      if (segment.end === undefined || segment.end === segment.start) return String(segment.start)
      return `${segment.start}-${segment.end}`
    })
    .filter(Boolean)
    .join(',')
}

export function formatReference(segments: VerseSegment[]): string {
  const normalized = normalizeSegments(segments)
  if (normalized.length === 0) return ''
  const parts: string[] = []
  let lastBook: number | null = null
  let lastChapter: number | null = null
  for (const segment of normalized) {
    const spec = isWholeChapter(segment) ? '' : formatVerseSpec([segment])
    if (lastBook !== segment.bookNumber) {
      if (spec) parts.push(`${segment.bookName} ${segment.chapter}:${spec}`)
      else parts.push(`${segment.bookName} ${segment.chapter}`)
      lastBook = segment.bookNumber
      lastChapter = segment.chapter
      continue
    }
    if (lastChapter !== segment.chapter) {
      if (spec) parts.push(`; ${segment.chapter}:${spec}`)
      else parts.push(`; ${segment.chapter}`)
      lastChapter = segment.chapter
      continue
    }
    if (spec) {
      const last = parts[parts.length - 1]
      parts[parts.length - 1] = last.includes(':') ? `${last},${spec}` : `${last}:${spec}`
    }
  }
  return parts.join('')
}

export function boundingRange(segments: VerseSegment[]): {
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number | null
  verseEnd: number | null
} | null {
  const normalized = normalizeSegments(segments)
  const first = normalized[0]
  if (!first) return null
  const sameChapter = normalized.filter(
    (segment) => segment.bookNumber === first.bookNumber && segment.chapter === first.chapter
  )
  if (sameChapter.some(isWholeChapter)) {
    return {
      bookNumber: first.bookNumber,
      bookName: first.bookName,
      chapter: first.chapter,
      verseStart: null,
      verseEnd: null
    }
  }
  const start = Math.min(...sameChapter.map(verseStart))
  const end = Math.max(...sameChapter.map((segment) => verseEnd(segment)))
  return {
    bookNumber: first.bookNumber,
    bookName: first.bookName,
    chapter: first.chapter,
    verseStart: Number.isFinite(start) ? start : null,
    verseEnd: Number.isFinite(end) ? end : null
  }
}

export function segmentsFromLegacyRange(
  bookNumber: number,
  bookName: string,
  chapter: number,
  verseStart?: number | null,
  verseEnd?: number | null
): VerseSegment[] {
  if (verseStart == null) {
    return [{ bookNumber, bookName, chapter }]
  }
  return replaceWithRange(bookNumber, bookName, chapter, verseStart, verseEnd ?? verseStart)
}

/** @deprecated Persisted plan shape before VRS-112. */
export interface LegacyScriptureRef {
  bookNumber: number
  bookName: string
  chapter: number
  verseStart?: number | null
  verseEnd?: number | null
  translationId: string
  segments?: VerseSegment[]
}

export function scriptureSelectionFromLegacyRef(ref: LegacyScriptureRef): ScriptureSelection {
  return {
    translationId: ref.translationId,
    segments:
      ref.segments && ref.segments.length > 0
        ? normalizeSegments(ref.segments)
        : segmentsFromLegacyRange(
            ref.bookNumber,
            ref.bookName,
            ref.chapter,
            ref.verseStart,
            ref.verseEnd
          )
  }
}

export function migrateScriptureProjectItem(item: ProjectItem): ProjectItem {
  if (item.type !== 'scripture') return item
  if (item.scriptureSelection) return item
  const legacy = (item as ProjectItem & { scriptureRef?: LegacyScriptureRef }).scriptureRef
  if (!legacy) return item
  return {
    ...item,
    scriptureSelection: scriptureSelectionFromLegacyRef(legacy)
  }
}

export function migrateScriptureProjectItems(items: ProjectItem[]): ProjectItem[] {
  return items.map(migrateScriptureProjectItem)
}

export function scriptureSelectionsMatch(a: ScriptureSelection, b: ScriptureSelection): boolean {
  if (a.translationId !== b.translationId) return false
  return (
    formatReference(normalizeSegments(a.segments)) ===
    formatReference(normalizeSegments(b.segments))
  )
}

export function favoriteSegmentsFromInfo(favorite: {
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
  segments?: VerseSegment[]
}): VerseSegment[] {
  if (favorite.segments && favorite.segments.length > 0) {
    return normalizeSegments(favorite.segments)
  }
  return segmentsFromLegacyRange(
    favorite.bookNumber,
    favorite.bookName,
    favorite.chapter,
    favorite.verseStart,
    favorite.verseEnd
  )
}

/** True when the typed numbers are a chapter with no verse spec (`John 3`, `Psalm 23`). */
export function isChapterOnlyReference(input: string): boolean {
  const { numbersPart } = splitBookAndNumbers(input.trim())
  return Boolean(numbersPart) && !numbersPart.includes(':') && !numbersPart.includes(';')
}

export type TypedReferenceIntent =
  | { type: 'none' }
  | { type: 'navigate-book'; book: { bookNumber: number; bookName: string } }
  | { type: 'navigate-chapter'; book: { bookNumber: number; bookName: string }; chapter: number }
  | { type: 'select'; segments: VerseSegment[] }

export function typedReferenceIntent(
  input: string,
  resolveBook: BookResolver
): TypedReferenceIntent {
  const parsed = parseReference(input, resolveBook)
  if (!parsed) {
    const { bookPart, numbersPart } = splitBookAndNumbers(input.trim())
    if (numbersPart) return { type: 'none' }
    const book = resolveBook(bookPart)
    return book ? { type: 'navigate-book', book } : { type: 'none' }
  }
  if (isChapterOnlyReference(input)) {
    const first = parsed[0]
    return {
      type: 'navigate-chapter',
      book: { bookNumber: first.bookNumber, bookName: first.bookName },
      chapter: first.chapter
    }
  }
  return { type: 'select', segments: parsed }
}

export function splitBookAndNumbers(input: string): { bookPart: string; numbersPart: string } {
  input = input
    .replace(/^(1st|2nd|3rd)\s+/i, (match) => match[0] + ' ')
    .replace(/\s+verses?\s+(?=\d)/i, ' ')
  const startsWithNum = /^[123]\s+/.test(input)
  const offset = startsWithNum ? 2 : 0
  let digitIndex = -1
  for (let i = offset; i < input.length; i++) {
    if (/\d/.test(input[i])) {
      digitIndex = i
      break
    }
  }
  if (digitIndex === -1) return { bookPart: input.trim(), numbersPart: '' }
  return {
    bookPart: input.slice(0, digitIndex).trim(),
    numbersPart: input.slice(digitIndex).trim()
  }
}

function parseVerseToken(token: string): { start: number; end: number } | null {
  const clean = token.trim()
  const m = clean.match(/^(\d+)(?:\s*-\s*(\d+))?$/)
  if (!m) return null
  const start = Number(m[1])
  const end = m[2] ? Number(m[2]) : start
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || start < 1) return null
  return { start, end }
}

const SINGLE_CHAPTER_BOOK_IDS = new Set(['OBD', 'OBA', 'PHM', '2JN', '3JN', 'JUD'])
export function singleChapter(book: NonNullable<ReturnType<BookResolver>>): boolean {
  return book.bookId
    ? SINGLE_CHAPTER_BOOK_IDS.has(book.bookId)
    : [31, 57, 63, 64, 65].includes(book.bookNumber)
}

export function parseReference(input: string, resolveBook: BookResolver): VerseSegment[] | null {
  const trimmed = input.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null
  const { bookPart, numbersPart } = splitBookAndNumbers(trimmed)
  const book = resolveBook(bookPart)
  if (!book) return null
  if (!numbersPart) return null

  const chapterChunks = (
    singleChapter(book) && !numbersPart.includes(':') ? '1:' + numbersPart : numbersPart
  )
    .split(';')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
  if (chapterChunks.length === 0) return null

  const segments: VerseSegment[] = []
  for (const chunk of chapterChunks) {
    const colon = chunk.indexOf(':')
    let chapterStr: string
    let verseStr: string | null
    if (colon === -1) {
      chapterStr = chunk
      verseStr = null
    } else {
      chapterStr = chunk.slice(0, colon).trim()
      verseStr = chunk.slice(colon + 1).trim()
    }
    const chapter = Number(chapterStr)
    if (!Number.isFinite(chapter) || chapter < 1) return null
    if (colon !== -1 && !verseStr) return null
    if (!verseStr) {
      segments.push({ bookNumber: book.bookNumber, bookName: book.bookName, chapter })
      continue
    }
    const tokens = verseStr
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean)
    if (tokens.length === 0) return null
    for (const token of tokens) {
      const range = parseVerseToken(token)
      if (!range) return null
      segments.push({
        bookNumber: book.bookNumber,
        bookName: book.bookName,
        chapter,
        start: range.start,
        end: range.end
      })
    }
  }
  return normalizeSegments(segments)
}

export function filterVerses<T extends { bookNumber: number; chapter: number; verse: number }>(
  verses: T[],
  segments: VerseSegment[]
): T[] {
  if (segments.length === 0) return []
  return verses.filter((verse) =>
    isVerseSelected(segments, verse.bookNumber, verse.chapter, verse.verse)
  )
}

export function resolveBookFromCatalog(
  part: string,
  books: ReadonlyArray<Pick<ScriptureBookInfo, 'bookNumber' | 'bookName'>>
): { bookNumber: number; bookName: string } | null {
  const needle = normalizeBookAlias(part)
  if (!needle) return null
  const exact = books.find((book) => normalizeBookAlias(book.bookName) === needle)
  if (exact) return { bookNumber: exact.bookNumber, bookName: exact.bookName }
  const prefixed = books.filter((book) => {
    const name = normalizeBookAlias(book.bookName)
    return name.startsWith(needle) || needle.startsWith(name)
  })
  if (prefixed.length === 1) {
    return { bookNumber: prefixed[0].bookNumber, bookName: prefixed[0].bookName }
  }
  return null
}
