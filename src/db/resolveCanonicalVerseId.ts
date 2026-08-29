import { and, eq } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { getDb } from './db'
import { getBooks } from './repositories/canonRepository'
import { canonicalVerses } from './schema'
import type * as schema from './schema'

export const PROTESTANT_CANON_ID = 'PROTESTANT'

export type VerseMapExceptionReason =
  | 'unknown_book_number'
  | 'no_such_canonical_verse'
  | 'ambiguous_match'

export type CanonicalVerseLookup =
  | { ok: true; canonicalVerseId: string }
  | { ok: false; reason: VerseMapExceptionReason }

let bookNumberToCodeCache: Map<number, string> | null = null

export function resetCanonicalVerseResolverCache(): void {
  bookNumberToCodeCache = null
}

function getBookCodeForNumber(bookNumber: number): string | null {
  if (!bookNumberToCodeCache) {
    bookNumberToCodeCache = new Map(
      getBooks(PROTESTANT_CANON_ID).map((book) => [book.position, book.id])
    )
  }
  return bookNumberToCodeCache.get(bookNumber) ?? null
}

export function resolveCanonicalVerseId(
  bookNumber: number,
  chapter: number,
  verse: number,
  db: BetterSQLite3Database<typeof schema> = getDb()
): CanonicalVerseLookup {
  const bookCode = getBookCodeForNumber(bookNumber)
  if (!bookCode) return { ok: false, reason: 'unknown_book_number' }

  const matches = db
    .select({ id: canonicalVerses.id })
    .from(canonicalVerses)
    .where(
      and(
        eq(canonicalVerses.bookId, bookCode),
        eq(canonicalVerses.chapter, chapter),
        eq(canonicalVerses.verse, verse)
      )
    )
    .all()

  if (matches.length === 0) return { ok: false, reason: 'no_such_canonical_verse' }
  if (matches.length > 1) return { ok: false, reason: 'ambiguous_match' }
  return { ok: true, canonicalVerseId: matches[0].id }
}
