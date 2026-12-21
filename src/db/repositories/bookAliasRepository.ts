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
let abbreviationCache: Map<string, string> | null = null
const loadedAbbreviationLanguages = new Set<string>()
const loadedDisplayNameLanguages = new Set<string>()

function pickPreferredAbbreviation(aliases: string[]): string {
  const upper = aliases.find((alias) => alias === alias.toUpperCase() && alias.length >= 3)
  if (upper) return upper
  const first = aliases[0]
  return first ? first.toUpperCase() : ''
}

function ensureAbbreviationCache(languageTag: string): void {
  if (loadedAbbreviationLanguages.has(languageTag)) {
    return
  }

  const db = getDb()
  const rows = db
    .select({
      bookId: bookAliases.bookId,
      alias: bookAliases.alias
    })
    .from(bookAliases)
    .where(and(eq(bookAliases.languageTag, languageTag), eq(bookAliases.aliasKind, 'ABBREVIATION')))
    .all()

  if (!abbreviationCache) {
    abbreviationCache = new Map()
  }

  const grouped = new Map<string, string[]>()
  for (const row of rows) {
    const aliases = grouped.get(row.bookId) ?? []
    aliases.push(row.alias)
    grouped.set(row.bookId, aliases)
  }
  for (const [bookId, aliases] of grouped) {
    abbreviationCache.set(`${languageTag}:${bookId}`, pickPreferredAbbreviation(aliases) || bookId)
  }

  loadedAbbreviationLanguages.add(languageTag)
}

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
  if (loadedDisplayNameLanguages.has(languageTag)) {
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
  loadedDisplayNameLanguages.add(languageTag)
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

export function getBookNumberForId(bookId: string): number | null {
  ensureBookCaches()
  return bookIdToNumberCache?.get(bookId) ?? null
}

/** Resolve a canonical 1-based book number to its alias metadata (VRS-362). */
export function resolveBookByNumber(
  bookNumber: number,
  languageTag = 'en'
): ResolvedBookAlias | null {
  if (!Number.isInteger(bookNumber) || bookNumber <= 0) return null
  ensureBookCaches()
  const bookId = bookNumberToIdCache?.get(bookNumber)
  if (!bookId) return null
  return {
    bookId,
    bookNumber,
    displayName: getBookDisplayNameForNumber(bookNumber, languageTag),
    aliasKind: 'DISPLAY_NAME'
  }
}

export function getBookAbbreviationForNumber(bookNumber: number, languageTag = 'en'): string {
  ensureBookCaches()
  const bookId = bookNumberToIdCache?.get(bookNumber)
  if (!bookId) return `BK${bookNumber}`

  ensureAbbreviationCache(languageTag)
  let abbrev = abbreviationCache?.get(`${languageTag}:${bookId}`)
  if (!abbrev && languageTag !== 'en') {
    ensureAbbreviationCache('en')
    abbrev = abbreviationCache?.get(`en:${bookId}`)
  }

  return abbrev ?? bookId
}

export function getBookDisplayNameForNumber(bookNumber: number, languageTag = 'en'): string {
  ensureBookCaches()
  const bookId = bookNumberToIdCache?.get(bookNumber)
  if (!bookId) return `Book ${bookNumber}`

  ensureDisplayNameCache(languageTag)
  let displayName = displayNameCache?.get(`${languageTag}:${bookId}`)
  if (!displayName && languageTag !== 'en') {
    ensureDisplayNameCache('en')
    displayName = displayNameCache?.get(`en:${bookId}`)
  }

  return displayName ?? bookId
}

/** Display names for all books that have DISPLAY_NAME aliases (VRS-111 / VRS-140). */
export function listBookDisplayNames(languageTag = 'en'): string[] {
  ensureDisplayNameCache(languageTag)
  const prefix = `${languageTag}:`
  const names: string[] = []
  for (const [key, alias] of displayNameCache ?? []) {
    if (key.startsWith(prefix) && alias.trim()) names.push(alias.trim())
  }
  if (names.length === 0 && languageTag !== 'en') {
    return listBookDisplayNames('en')
  }
  return names.sort((a, b) => a.localeCompare(b))
}

/** Reset caches — for unit tests only. */
export function resetBookAliasCaches(): void {
  bookNumberToIdCache = null
  bookIdToNumberCache = null
  displayNameCache = null
  abbreviationCache = null
  loadedAbbreviationLanguages.clear()
  loadedDisplayNameLanguages.clear()
}
