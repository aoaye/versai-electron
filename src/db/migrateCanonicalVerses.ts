import { randomUUID } from 'crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { getDb } from './db'
import { getBooks } from './repositories/canonRepository'
import {
  bibleTranslations,
  bibleVerses,
  canonicalVerses,
  settings,
  verseMapExceptions
} from './schema'
import type * as schema from './schema'
import { rebuildVerseFtsForTranslation } from './scriptureFts'

function rebuildVerseFtsSafe(translationId: string): void {
  try {
    rebuildVerseFtsForTranslation(translationId)
  } catch (err) {
    console.warn(`[scripture_fts] verse rebuild failed for ${translationId}:`, err)
  }
}

export const PROTESTANT_CANON_ID = 'PROTESTANT'
export const DEFAULT_BACKFILL_BATCH_SIZE = 500

export type VerseMapExceptionReason =
  | 'unknown_book_number'
  | 'no_such_canonical_verse'
  | 'ambiguous_match'

export type CanonicalBackfillStatus = 'pending' | 'in_progress' | 'complete'

export interface CanonicalBackfillProgress {
  lastRowid: number
  status: CanonicalBackfillStatus
  mapped: number
  exceptions: number
  processed: number
}

export interface BackfillBatchResult {
  processed: number
  mapped: number
  exceptions: number
  complete: boolean
}

export interface TranslationBackfillStatus {
  translationId: string
  status: CanonicalBackfillStatus
  lastRowid: number
  mapped: number
  exceptions: number
  pending: number
}

function progressSettingKey(translationId: string): string {
  return `canonical_backfill:${translationId}`
}

export function resetTranslationBackfillProgress(translationId: string): void {
  const db = getDb()
  db.delete(settings)
    .where(eq(settings.key, progressSettingKey(translationId)))
    .run()
}

let bookNumberToCodeCache: Map<number, string> | null = null

export function resetBookNumberCache(): void {
  bookNumberToCodeCache = null
}

function getBookCodeForNumber(bookNumber: number): string | null {
  if (!bookNumberToCodeCache) {
    bookNumberToCodeCache = new Map()
    for (const book of getBooks(PROTESTANT_CANON_ID)) {
      bookNumberToCodeCache.set(book.position, book.id)
    }
  }
  return bookNumberToCodeCache.get(bookNumber) ?? null
}

function lookupCanonicalVerseId(
  bookCode: string,
  chapter: number,
  verse: number
): { ok: true; id: string } | { ok: false; reason: 'no_such_canonical_verse' | 'ambiguous_match' } {
  const db = getDb()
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

  if (matches.length === 0) {
    return { ok: false, reason: 'no_such_canonical_verse' }
  }
  if (matches.length > 1) {
    return { ok: false, reason: 'ambiguous_match' }
  }
  return { ok: true, id: matches[0].id }
}

function readProgress(translationId: string): CanonicalBackfillProgress {
  const db = getDb()
  const entry = db
    .select()
    .from(settings)
    .where(eq(settings.key, progressSettingKey(translationId)))
    .get()
  if (!entry) {
    return {
      lastRowid: 0,
      status: 'pending',
      mapped: 0,
      exceptions: 0,
      processed: 0
    }
  }
  return JSON.parse(entry.value) as CanonicalBackfillProgress
}

function writeProgress(
  db: BetterSQLite3Database<typeof schema>,
  translationId: string,
  progress: CanonicalBackfillProgress
): void {
  db.insert(settings)
    .values({ key: progressSettingKey(translationId), value: JSON.stringify(progress) })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: JSON.stringify(progress) }
    })
    .run()
}

function countPendingRows(db: BetterSQLite3Database<typeof schema>, translationId: string): number {
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        isNull(bibleVerses.canonicalVerseId),
        sql`${bibleVerses.id} NOT IN (
          SELECT ${verseMapExceptions.bibleVerseId}
          FROM ${verseMapExceptions}
          WHERE ${verseMapExceptions.translationId} = ${translationId}
        )`
      )
    )
    .get()
  return row?.count ?? 0
}

export function backfillTranslation(
  translationId: string,
  batchSize: number = DEFAULT_BACKFILL_BATCH_SIZE
): BackfillBatchResult {
  const db = getDb()
  const progress = readProgress(translationId)
  const pendingBefore = countPendingRows(db, translationId)

  if (pendingBefore === 0) {
    if (progress.status !== 'complete') {
      writeProgress(db, translationId, { ...progress, status: 'complete' })
      rebuildVerseFtsSafe(translationId)
    }
    return { processed: 0, mapped: 0, exceptions: 0, complete: true }
  }

  const batch = db
    .select({
      rowid: sql<number>`rowid`.as('rowid'),
      id: bibleVerses.id,
      bookNumber: bibleVerses.bookNumber,
      chapter: bibleVerses.chapter,
      verse: bibleVerses.verse
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        sql`rowid > ${progress.lastRowid}`,
        isNull(bibleVerses.canonicalVerseId),
        sql`${bibleVerses.id} NOT IN (
          SELECT ${verseMapExceptions.bibleVerseId}
          FROM ${verseMapExceptions}
          WHERE ${verseMapExceptions.translationId} = ${translationId}
        )`
      )
    )
    .orderBy(sql`rowid`)
    .limit(batchSize)
    .all()

  if (batch.length === 0) {
    const pending = countPendingRows(db, translationId)
    if (pending > 0 && progress.lastRowid > 0) {
      writeProgress(db, translationId, {
        ...progress,
        lastRowid: 0,
        status: 'in_progress'
      })
      return backfillTranslation(translationId, batchSize)
    }

    const completed: CanonicalBackfillProgress = {
      ...progress,
      status: 'complete'
    }
    writeProgress(db, translationId, completed)
    rebuildVerseFtsSafe(translationId)
    return { processed: 0, mapped: 0, exceptions: 0, complete: true }
  }

  let batchMapped = 0
  let batchExceptions = 0
  let maxRowid = progress.lastRowid

  db.transaction((tx) => {
    for (const row of batch) {
      maxRowid = Math.max(maxRowid, row.rowid)
      const bookCode = getBookCodeForNumber(row.bookNumber)

      if (!bookCode) {
        tx.insert(verseMapExceptions)
          .values({
            id: randomUUID(),
            translationId,
            bibleVerseId: row.id,
            bookNumber: row.bookNumber,
            chapter: row.chapter,
            verse: row.verse,
            reason: 'unknown_book_number',
            createdAt: new Date()
          })
          .run()
        batchExceptions += 1
        continue
      }

      const lookup = lookupCanonicalVerseId(bookCode, row.chapter, row.verse)
      if (!lookup.ok) {
        tx.insert(verseMapExceptions)
          .values({
            id: randomUUID(),
            translationId,
            bibleVerseId: row.id,
            bookNumber: row.bookNumber,
            chapter: row.chapter,
            verse: row.verse,
            reason: lookup.reason,
            createdAt: new Date()
          })
          .run()
        batchExceptions += 1
        continue
      }

      tx.update(bibleVerses)
        .set({ canonicalVerseId: lookup.id })
        .where(eq(bibleVerses.id, row.id))
        .run()
      batchMapped += 1
    }

    const pendingAfterBatch = countPendingRows(tx, translationId)
    const nextProgress: CanonicalBackfillProgress = {
      lastRowid: maxRowid,
      status: pendingAfterBatch === 0 ? 'complete' : 'in_progress',
      mapped: progress.mapped + batchMapped,
      exceptions: progress.exceptions + batchExceptions,
      processed: progress.processed + batch.length
    }
    writeProgress(tx, translationId, nextProgress)
  })

  const pendingAfterBatch = countPendingRows(db, translationId)
  if (pendingAfterBatch === 0) {
    rebuildVerseFtsSafe(translationId)
  }
  return {
    processed: batch.length,
    mapped: batchMapped,
    exceptions: batchExceptions,
    complete: pendingAfterBatch === 0
  }
}

export function getBackfillStatus(): TranslationBackfillStatus[] {
  const db = getDb()
  const translations = db.select({ id: bibleTranslations.id }).from(bibleTranslations).all()

  return translations.map(({ id: translationId }) => {
    const progress = readProgress(translationId)
    const pending = countPendingRows(db, translationId)
    const status: CanonicalBackfillStatus =
      pending === 0 ? 'complete' : progress.status === 'complete' ? 'in_progress' : progress.status

    return {
      translationId,
      status,
      lastRowid: progress.lastRowid,
      mapped: progress.mapped,
      exceptions: progress.exceptions,
      pending
    }
  })
}

/** Runs batches until the translation backfill is complete. */
export function backfillTranslationUntilComplete(
  translationId: string,
  batchSize: number = DEFAULT_BACKFILL_BATCH_SIZE,
  onBatch?: (result: BackfillBatchResult) => void
): BackfillBatchResult {
  let lastResult: BackfillBatchResult = {
    processed: 0,
    mapped: 0,
    exceptions: 0,
    complete: false
  }

  while (!lastResult.complete) {
    lastResult = backfillTranslation(translationId, batchSize)
    onBatch?.(lastResult)
    if (lastResult.processed === 0) {
      break
    }
  }

  return lastResult
}
