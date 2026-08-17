import { and, eq, isNull, or, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { getBooks, getCanonicalVerse } from './canonRepository'
import { bibleVerses, canonicalVerses, verseAlignments, verseMapExceptions } from '../schema'
import type { VerseAlignmentKind } from '../schema'

export type ResolvedAlignmentKind = 'ONE_TO_ONE' | VerseAlignmentKind

export interface LocalVerseAddress {
  bookNumber: number
  chapter: number
  verse: number
}

export interface LocalVerseSpan {
  bookNumber: number
  chapter: number
  verseStart: number
  verseEnd: number
}

export interface CanonicalVerseSpan {
  startId: string
  endId: string
}

export type TranslationResolution =
  | { kind: 'ONE_TO_ONE'; local: LocalVerseAddress; bibleVerseId: string }
  | { kind: 'OMITTED' }
  | { kind: 'MERGED'; local: LocalVerseAddress; canonicalSpan: CanonicalVerseSpan }
  | { kind: 'SPLIT'; locals: LocalVerseAddress[]; canonicalVerseId: string }
  | { kind: 'OFFSET'; local: LocalVerseAddress }

export type CanonicalResolution =
  | { kind: 'ONE_TO_ONE'; canonicalVerseId: string }
  | { kind: 'MERGED'; canonicalSpan: CanonicalVerseSpan }
  | { kind: 'SPLIT'; canonicalVerseId: string; localSpan: LocalVerseSpan }
  | { kind: 'OFFSET'; canonicalVerseId: string }

const PROTESTANT_CANON_ID = 'PROTESTANT'

let bookNumberToIdCache: Map<number, string> | null = null
let bookIdToNumberCache: Map<string, number> | null = null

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

function bookNumberForId(bookId: string): number | null {
  ensureBookCaches()
  return bookIdToNumberCache?.get(bookId) ?? null
}

function bookIdForNumber(bookNumber: number): string | null {
  ensureBookCaches()
  return bookNumberToIdCache?.get(bookNumber) ?? null
}

function translationScope(translationId: string): ReturnType<typeof or> {
  return or(isNull(verseAlignments.translationId), eq(verseAlignments.translationId, translationId))
}

function isInOrdinalSpan(targetOrdinal: number, startId: string, endId: string): boolean {
  const start = getCanonicalVerse(startId)
  const end = getCanonicalVerse(endId)
  if (!start || !end) {
    return false
  }
  return targetOrdinal >= start.ordinal && targetOrdinal <= end.ordinal
}

function findOffsetRule(
  translationId: string,
  bookId: string,
  chapter: number
): typeof verseAlignments.$inferSelect | undefined {
  const db = getDb()
  return db
    .select()
    .from(verseAlignments)
    .where(
      and(
        translationScope(translationId),
        eq(verseAlignments.kind, 'OFFSET'),
        eq(verseAlignments.offsetBookId, bookId),
        sql`${verseAlignments.offsetChapterStart} <= ${chapter}`,
        sql`${verseAlignments.offsetChapterEnd} >= ${chapter}`
      )
    )
    .get()
}

export function resolveInTranslation(
  canonicalVerseId: string,
  translationId: string
): TranslationResolution | null {
  const canonical = getCanonicalVerse(canonicalVerseId)
  if (!canonical) {
    return null
  }

  const db = getDb()

  const omitted = db
    .select()
    .from(verseAlignments)
    .where(and(translationScope(translationId), eq(verseAlignments.kind, 'OMITTED')))
    .all()
    .find(
      (row) =>
        row.canonicalVerseIdStart &&
        row.canonicalVerseIdEnd &&
        isInOrdinalSpan(canonical.ordinal, row.canonicalVerseIdStart, row.canonicalVerseIdEnd)
    )
  if (omitted) {
    return { kind: 'OMITTED' }
  }

  const deviationRows = db
    .select()
    .from(verseAlignments)
    .where(
      and(
        translationScope(translationId),
        or(eq(verseAlignments.kind, 'MERGED'), eq(verseAlignments.kind, 'SPLIT'))
      )
    )
    .all()

  for (const row of deviationRows) {
    if (
      !row.canonicalVerseIdStart ||
      !row.canonicalVerseIdEnd ||
      !isInOrdinalSpan(canonical.ordinal, row.canonicalVerseIdStart, row.canonicalVerseIdEnd)
    ) {
      continue
    }

    if (
      row.kind === 'MERGED' &&
      row.localBookNumber != null &&
      row.localChapter != null &&
      row.localVerseStart != null
    ) {
      return {
        kind: 'MERGED',
        local: {
          bookNumber: row.localBookNumber,
          chapter: row.localChapter,
          verse: row.localVerseStart
        },
        canonicalSpan: {
          startId: row.canonicalVerseIdStart,
          endId: row.canonicalVerseIdEnd
        }
      }
    }

    if (
      row.kind === 'SPLIT' &&
      row.localBookNumber != null &&
      row.localChapter != null &&
      row.localVerseStart != null &&
      row.localVerseEnd != null
    ) {
      const locals: LocalVerseAddress[] = []
      for (let verse = row.localVerseStart; verse <= row.localVerseEnd; verse += 1) {
        locals.push({
          bookNumber: row.localBookNumber,
          chapter: row.localChapter,
          verse
        })
      }
      return {
        kind: 'SPLIT',
        locals,
        canonicalVerseId: row.canonicalVerseIdStart
      }
    }
  }

  const bibleRow = db
    .select()
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        eq(bibleVerses.canonicalVerseId, canonicalVerseId)
      )
    )
    .get()

  if (bibleRow) {
    return {
      kind: 'ONE_TO_ONE',
      local: {
        bookNumber: bibleRow.bookNumber,
        chapter: bibleRow.chapter,
        verse: bibleRow.verse
      },
      bibleVerseId: bibleRow.id
    }
  }

  const offsetRule = findOffsetRule(translationId, canonical.bookId, canonical.chapter)
  if (offsetRule?.offsetDelta != null) {
    const bookNumber = bookNumberForId(canonical.bookId)
    if (bookNumber) {
      return {
        kind: 'OFFSET',
        local: {
          bookNumber,
          chapter: canonical.chapter,
          verse: canonical.verse + offsetRule.offsetDelta
        }
      }
    }
  }

  return null
}

export function toCanonical(
  translationId: string,
  local: LocalVerseAddress
): CanonicalResolution | null {
  const db = getDb()
  const bookId = bookIdForNumber(local.bookNumber)
  if (!bookId) {
    return null
  }

  const offsetRule = findOffsetRule(translationId, bookId, local.chapter)
  if (offsetRule?.offsetDelta != null) {
    const canonicalVerseNumber = local.verse - offsetRule.offsetDelta
    if (canonicalVerseNumber > 0) {
      const canonicalRow = db
        .select({ id: canonicalVerses.id })
        .from(canonicalVerses)
        .where(
          and(
            eq(canonicalVerses.bookId, bookId),
            eq(canonicalVerses.chapter, local.chapter),
            eq(canonicalVerses.verse, canonicalVerseNumber)
          )
        )
        .get()
      if (canonicalRow) {
        return { kind: 'OFFSET', canonicalVerseId: canonicalRow.id }
      }
    }
  }

  const deviationRows = db
    .select()
    .from(verseAlignments)
    .where(
      and(
        translationScope(translationId),
        or(eq(verseAlignments.kind, 'MERGED'), eq(verseAlignments.kind, 'SPLIT'))
      )
    )
    .all()

  for (const row of deviationRows) {
    if (
      row.localBookNumber !== local.bookNumber ||
      row.localChapter !== local.chapter ||
      row.localVerseStart == null
    ) {
      continue
    }

    const localEnd = row.localVerseEnd ?? row.localVerseStart
    if (local.verse < row.localVerseStart || local.verse > localEnd) {
      continue
    }

    if (row.kind === 'MERGED' && row.canonicalVerseIdStart && row.canonicalVerseIdEnd) {
      return {
        kind: 'MERGED',
        canonicalSpan: {
          startId: row.canonicalVerseIdStart,
          endId: row.canonicalVerseIdEnd
        }
      }
    }

    if (row.kind === 'SPLIT' && row.canonicalVerseIdStart) {
      return {
        kind: 'SPLIT',
        canonicalVerseId: row.canonicalVerseIdStart,
        localSpan: {
          bookNumber: local.bookNumber,
          chapter: local.chapter,
          verseStart: row.localVerseStart,
          verseEnd: localEnd
        }
      }
    }
  }

  const bibleRow = db
    .select()
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        eq(bibleVerses.bookNumber, local.bookNumber),
        eq(bibleVerses.chapter, local.chapter),
        eq(bibleVerses.verse, local.verse)
      )
    )
    .get()

  if (bibleRow?.canonicalVerseId) {
    return { kind: 'ONE_TO_ONE', canonicalVerseId: bibleRow.canonicalVerseId }
  }

  return null
}

export interface UnresolvedVerseMapException {
  id: string
  translationId: string
  bibleVerseId: string
  bookNumber: number
  chapter: number
  verse: number
  reason: string
}

export function listUnresolvedVerseMapExceptions(): UnresolvedVerseMapException[] {
  const db = getDb()
  return db
    .select({
      id: verseMapExceptions.id,
      translationId: verseMapExceptions.translationId,
      bibleVerseId: verseMapExceptions.bibleVerseId,
      bookNumber: verseMapExceptions.bookNumber,
      chapter: verseMapExceptions.chapter,
      verse: verseMapExceptions.verse,
      reason: verseMapExceptions.reason
    })
    .from(verseMapExceptions)
    .where(isNull(verseMapExceptions.resolvedAt))
    .all()
}

export function reconcileVerseMapExceptions(): number {
  const db = getDb()
  const unresolved = listUnresolvedVerseMapExceptions()
  let resolvedCount = 0
  const now = new Date()

  db.transaction((tx) => {
    for (const exception of unresolved) {
      const canonical = toCanonical(exception.translationId, {
        bookNumber: exception.bookNumber,
        chapter: exception.chapter,
        verse: exception.verse
      })

      const explainedByAlignment =
        canonical != null ||
        db
          .select()
          .from(verseAlignments)
          .where(
            and(
              translationScope(exception.translationId),
              eq(verseAlignments.kind, 'MERGED'),
              eq(verseAlignments.localBookNumber, exception.bookNumber),
              eq(verseAlignments.localChapter, exception.chapter),
              sql`${verseAlignments.localVerseStart} <= ${exception.verse}`,
              sql`COALESCE(${verseAlignments.localVerseEnd}, ${verseAlignments.localVerseStart}) >= ${exception.verse}`
            )
          )
          .get() != null

      if (explainedByAlignment) {
        tx.update(verseMapExceptions)
          .set({ resolvedAt: now })
          .where(eq(verseMapExceptions.id, exception.id))
          .run()
        resolvedCount += 1
      }
    }
  })

  return resolvedCount
}

/** @internal Test helper */
export function resetAlignmentBookCaches(): void {
  bookNumberToIdCache = null
  bookIdToNumberCache = null
}
