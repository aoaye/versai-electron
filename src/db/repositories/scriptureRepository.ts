import { eq, and, asc, like, gte, lte } from 'drizzle-orm'
import { getDb } from '../db'
import { bibleVerses, favoriteScriptures } from '../schema'

export interface ScriptureBookInfo {
  bookNumber: number
  bookName: string
  bookAbbreviation: string
}

export interface ScriptureVerseInfo {
  id: string
  translationId: string
  bookNumber: number
  bookName: string
  bookAbbreviation: string
  chapter: number
  verse: number
  text: string
}

export interface FavoriteScriptureInfo {
  id: string
  bookNumber: number
  bookName: string
  chapter: number
  verseStart: number
  verseEnd: number
  createdAt: Date
}

/**
 * Fetch list of distinct books available in a translation.
 */
export async function getBooksForTranslation(translationId: string): Promise<ScriptureBookInfo[]> {
  const db = getDb()
  return db
    .select({
      bookNumber: bibleVerses.bookNumber,
      bookName: bibleVerses.bookName,
      bookAbbreviation: bibleVerses.bookAbbreviation
    })
    .from(bibleVerses)
    .where(eq(bibleVerses.translationId, translationId))
    .groupBy(bibleVerses.bookNumber, bibleVerses.bookName, bibleVerses.bookAbbreviation)
    .orderBy(asc(bibleVerses.bookNumber))
    .all()
}

/**
 * Get count of chapters in a specific book.
 */
export async function getChaptersCount(translationId: string, bookNumber: number): Promise<number> {
  const db = getDb()
  const result = db
    .select({
      chapter: bibleVerses.chapter
    })
    .from(bibleVerses)
    .where(
      and(eq(bibleVerses.translationId, translationId), eq(bibleVerses.bookNumber, bookNumber))
    )
    .groupBy(bibleVerses.chapter)
    .all()
  return result.length
}

/**
 * Get count of verses in a specific chapter of a book.
 */
export async function getVersesCount(
  translationId: string,
  bookNumber: number,
  chapter: number
): Promise<number> {
  const db = getDb()
  const result = db
    .select({
      verse: bibleVerses.verse
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        eq(bibleVerses.bookNumber, bookNumber),
        eq(bibleVerses.chapter, chapter)
      )
    )
    .all()
  return result.length
}

/**
 * Get verses by book, chapter, and verse range.
 */
export async function getVersesByRange(
  translationId: string,
  bookNumber: number,
  chapter: number,
  start?: number | null,
  end?: number | null
): Promise<ScriptureVerseInfo[]> {
  const db = getDb()
  const conditions = [
    eq(bibleVerses.translationId, translationId),
    eq(bibleVerses.bookNumber, bookNumber),
    eq(bibleVerses.chapter, chapter)
  ]

  if (start !== undefined && start !== null) {
    if (end !== undefined && end !== null && end >= start) {
      conditions.push(gte(bibleVerses.verse, start))
      conditions.push(lte(bibleVerses.verse, end))
    } else {
      conditions.push(eq(bibleVerses.verse, start))
    }
  }

  return db
    .select({
      id: bibleVerses.id,
      translationId: bibleVerses.translationId,
      bookNumber: bibleVerses.bookNumber,
      bookName: bibleVerses.bookName,
      bookAbbreviation: bibleVerses.bookAbbreviation,
      chapter: bibleVerses.chapter,
      verse: bibleVerses.verse,
      text: bibleVerses.text
    })
    .from(bibleVerses)
    .where(and(...conditions))
    .orderBy(asc(bibleVerses.verse))
    .all()
}

/**
 * Get every verse in a book, ordered by chapter then verse.
 */
export async function getVersesByBook(
  translationId: string,
  bookNumber: number
): Promise<ScriptureVerseInfo[]> {
  const db = getDb()
  return db
    .select({
      id: bibleVerses.id,
      translationId: bibleVerses.translationId,
      bookNumber: bibleVerses.bookNumber,
      bookName: bibleVerses.bookName,
      bookAbbreviation: bibleVerses.bookAbbreviation,
      chapter: bibleVerses.chapter,
      verse: bibleVerses.verse,
      text: bibleVerses.text
    })
    .from(bibleVerses)
    .where(
      and(eq(bibleVerses.translationId, translationId), eq(bibleVerses.bookNumber, bookNumber))
    )
    .orderBy(asc(bibleVerses.chapter), asc(bibleVerses.verse))
    .all()
}

/**
 * Search Bible text by keyword.
 */
export async function searchVerses(
  translationId: string,
  query: string,
  limit = 100
): Promise<ScriptureVerseInfo[]> {
  const db = getDb()
  return db
    .select({
      id: bibleVerses.id,
      translationId: bibleVerses.translationId,
      bookNumber: bibleVerses.bookNumber,
      bookName: bibleVerses.bookName,
      bookAbbreviation: bibleVerses.bookAbbreviation,
      chapter: bibleVerses.chapter,
      verse: bibleVerses.verse,
      text: bibleVerses.text
    })
    .from(bibleVerses)
    .where(and(eq(bibleVerses.translationId, translationId), like(bibleVerses.text, `%${query}%`)))
    .orderBy(asc(bibleVerses.bookNumber), asc(bibleVerses.chapter), asc(bibleVerses.verse))
    .limit(limit)
    .all()
}

/**
 * Get all favorite scriptures.
 */
export async function getFavoriteScriptures(): Promise<FavoriteScriptureInfo[]> {
  const db = getDb()
  return db.select().from(favoriteScriptures).orderBy(asc(favoriteScriptures.createdAt)).all()
}

/**
 * Add a scripture passage to favorites.
 */
export async function addFavoriteScripture(
  bookNumber: number,
  bookName: string,
  chapter: number,
  verseStart: number,
  verseEnd: number
): Promise<FavoriteScriptureInfo> {
  const db = getDb()
  const id = Math.random().toString(36).substring(2, 9)
  const newItem = {
    id,
    bookNumber,
    bookName,
    chapter,
    verseStart,
    verseEnd,
    createdAt: new Date()
  }
  db.insert(favoriteScriptures).values(newItem).run()
  return newItem
}

/**
 * Delete a scripture favorite.
 */
export async function deleteFavoriteScripture(id: string): Promise<void> {
  const db = getDb()
  db.delete(favoriteScriptures).where(eq(favoriteScriptures.id, id)).run()
}
