import type { ScriptureVerseInfo } from '../types'

const CANONICAL_VERSE_PATTERN = /^[A-Z0-9]{2,3}\.\d+\.\d+$/

export function isCanonicalVerseId(value: string): boolean {
  return CANONICAL_VERSE_PATTERN.test(value)
}

export function parseCanonicalVerseId(
  value: string
): { bookId: string; chapter: number; verse: number } | null {
  if (!isCanonicalVerseId(value)) {
    return null
  }
  const [bookId, chapterText, verseText] = value.split('.')
  const chapter = Number(chapterText)
  const verse = Number(verseText)
  if (
    !bookId ||
    !Number.isInteger(chapter) ||
    !Number.isInteger(verse) ||
    chapter < 1 ||
    verse < 1
  ) {
    return null
  }
  return { bookId, chapter, verse }
}

export function formatCanonicalVerseId(bookId: string, chapter: number, verse: number): string {
  return `${bookId}.${chapter}.${verse}`
}

/** An omitted verse must not silently shift or shorten a labelled passage. */
export function hasCompleteChapterRange(
  rows: readonly ScriptureVerseInfo[],
  translationId: string,
  bookNumber: number,
  chapter: number,
  start: number,
  end: number
): boolean {
  return (
    rows.length > 0 &&
    (end === Number.MAX_SAFE_INTEGER || rows.at(-1)?.verse === end) &&
    rows.every(
      (v, i) =>
        v.chapter === chapter &&
        v.bookNumber === bookNumber &&
        v.verse === start + i &&
        (!v.translationId || v.translationId === translationId)
    )
  )
}

/** Locale-independent last resort for equal evidence, matching SQLite BINARY on ASCII IDs. */
export function compareCanonicalIds(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1
}
