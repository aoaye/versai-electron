import { count, eq, and, gte, lte } from 'drizzle-orm'
import { getDb } from '../db'
import { canons, books, canonBooks, canonicalVerses } from '../schema'

export const CANONICAL_VERSE_RANGE_MAX_SPAN = 500

export interface CanonInfo {
  id: string
  name: string
}

export interface BookInfo {
  id: string
  testament: string
  chapterCount: number
  position: number
}

export interface CanonicalVerseInfo {
  id: string
  bookId: string
  chapter: number
  verse: number
  ordinal: number
}

export function getCanons(): CanonInfo[] {
  const db = getDb()
  return db.select().from(canons).orderBy(canons.id).all()
}

export function getBooks(canonId: string): BookInfo[] {
  const db = getDb()
  return db
    .select({
      id: books.id,
      testament: books.testament,
      chapterCount: books.chapterCount,
      position: canonBooks.position
    })
    .from(canonBooks)
    .innerJoin(books, eq(canonBooks.bookId, books.id))
    .where(eq(canonBooks.canonId, canonId))
    .orderBy(canonBooks.position)
    .all()
}

export function getCanonicalVerse(id: string): CanonicalVerseInfo | undefined {
  const db = getDb()
  return db.select().from(canonicalVerses).where(eq(canonicalVerses.id, id)).get()
}

export function getCanonicalVersesInRange(
  startOrdinal: number,
  endOrdinal: number
): CanonicalVerseInfo[] {
  if (startOrdinal > endOrdinal) {
    return []
  }
  if (endOrdinal - startOrdinal + 1 > CANONICAL_VERSE_RANGE_MAX_SPAN) {
    throw new Error(`Canonical verse range span exceeds ${CANONICAL_VERSE_RANGE_MAX_SPAN} verses`)
  }

  const db = getDb()
  return db
    .select()
    .from(canonicalVerses)
    .where(
      and(gte(canonicalVerses.ordinal, startOrdinal), lte(canonicalVerses.ordinal, endOrdinal))
    )
    .orderBy(canonicalVerses.ordinal)
    .all()
}

export function resolveOrdinal(bookCode: string, chapter: number, verse: number): number | null {
  const db = getDb()
  const row = db
    .select({ ordinal: canonicalVerses.ordinal })
    .from(canonicalVerses)
    .where(
      and(
        eq(canonicalVerses.bookId, bookCode),
        eq(canonicalVerses.chapter, chapter),
        eq(canonicalVerses.verse, verse)
      )
    )
    .get()
  return row?.ordinal ?? null
}

export function getCanonicalScriptureCounts(): {
  canons: number
  books: number
  canonBooks: number
  canonicalVerses: number
} {
  const db = getDb()
  const [canonCount, bookCount, canonBookCount, verseCount] = [
    db.select({ count: count() }).from(canons).get()?.count ?? 0,
    db.select({ count: count() }).from(books).get()?.count ?? 0,
    db.select({ count: count() }).from(canonBooks).get()?.count ?? 0,
    db.select({ count: count() }).from(canonicalVerses).get()?.count ?? 0
  ]
  return {
    canons: canonCount,
    books: bookCount,
    canonBooks: canonBookCount,
    canonicalVerses: verseCount
  }
}
