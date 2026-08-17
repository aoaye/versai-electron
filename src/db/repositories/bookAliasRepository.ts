import { and, eq } from 'drizzle-orm'
import { getDb } from '../db'
import { bookAliases, type BookAliasKind } from '../schema'
import { getBooks } from './canonRepository'
import { normalizeBookAlias } from '../../shared/bookAliasNormalization'

export interface ResolvedBookAlias {
  bookId: string
  bookNumber: number
  displayName: string
  aliasKind: BookAliasKind
}

const PROTESTANT_CANON_ID = 'PROTESTANT'

let bookNumberToIdCache: Map<number, string> | null = null
let bookIdToNumberCache: Map<string, number> | null = null
let displayNameCache: Map<string, string> | null = null

function ensureBookCaches(): void {
  if (!bookNumberToIdCache || !bookIdToNumberCache) {
    bookNumberToIdCache = new Map()
    bookIdToNumberCache = new Map()
    for (const book of getBooks(PROTESTANT_CANON_ID)) {
      bookNumberToIdCache.set(book.position, book.id)
      bookIdToNumberCache.set(book.id, book.position)
    }
  }
}

function ensureDisplayNameCache(languageTag: string): void {
  const cacheKeyPrefix = `${languageTag}:`
  if (
    displayNameCache &&
    [...displayNameCache.keys()].some((key) => key.startsWith(cacheKeyPrefix))
  ) {
    return
  }

  const db = getDb()
  const rows = db
    .select({
      bookId: bookAliases.bookId,
      alias: bookAliases.alias
    })
    .from(bookAliases)
    .where(and(eq(bookAliases.languageTag, languageTag), eq(bookAliases.aliasKind, 'DISPLAY_NAME')))
    .all()

  if (!displayNameCache) {
    displayNameCache = new Map()
  }
  for (const row of rows) {
    displayNameCache.set(`${languageTag}:${row.bookId}`, row.alias)
  }
}

function bookNumberForId(bookId: string): number | null {
  ensureBookCaches()
  return bookIdToNumberCache?.get(bookId) ?? null
}

function displayNameForBook(bookId: string, languageTag: string): string {
  ensureDisplayNameCache(languageTag)
  return displayNameCache?.get(`${languageTag}:${bookId}`) ?? bookId
}

function lookupBookAlias(
  normalised: string,
  languageTag: string
): Omit<ResolvedBookAlias, never> | null {
  const db = getDb()
  const row = db
    .select()
    .from(bookAliases)
    .where(
      and(eq(bookAliases.languageTag, languageTag), eq(bookAliases.normalisedAlias, normalised))
    )
    .get()

  if (!row) return null

  const bookNumber = bookNumberForId(row.bookId)
  if (bookNumber === null) return null

  return {
    bookId: row.bookId,
    bookNumber,
    displayName: displayNameForBook(row.bookId, languageTag),
    aliasKind: row.aliasKind
  }
}

export function resolveBookAlias(input: string, languageTag = 'en'): ResolvedBookAlias | null {
  const normalised = normalizeBookAlias(input)
  if (!normalised) return null

  const resolved = lookupBookAlias(normalised, languageTag)
  if (resolved) return resolved

  if (languageTag !== 'en') {
    return lookupBookAlias(normalised, 'en')
  }

  return null
}

export function getBookAbbreviationForNumber(bookNumber: number, languageTag = 'en'): string {
  ensureBookCaches()
  const bookId = bookNumberToIdCache?.get(bookNumber)
  if (!bookId) return `BK${bookNumber}`

  const db = getDb()
  const row = db
    .select({ alias: bookAliases.alias })
    .from(bookAliases)
    .where(
      and(
        eq(bookAliases.bookId, bookId),
        eq(bookAliases.languageTag, languageTag),
        eq(bookAliases.aliasKind, 'ABBREVIATION')
      )
    )
    .all()
    .find((entry) => entry.alias === entry.alias.toUpperCase() && entry.alias.length >= 3)

  if (row) return row.alias

  const fallback = db
    .select({ alias: bookAliases.alias })
    .from(bookAliases)
    .where(
      and(
        eq(bookAliases.bookId, bookId),
        eq(bookAliases.languageTag, languageTag),
        eq(bookAliases.aliasKind, 'ABBREVIATION')
      )
    )
    .get()

  return fallback?.alias.toUpperCase() ?? bookId
}

/** Reset caches — for unit tests only. */
export function resetBookAliasCaches(): void {
  bookNumberToIdCache = null
  bookIdToNumberCache = null
  displayNameCache = null
}
