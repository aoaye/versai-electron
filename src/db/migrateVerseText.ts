import { and, eq, isNull, or, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { normalizeVerseText, toSearchText } from '../shared/textNormalization'
import { getDb } from './db'
import { bibleTranslations, bibleVerses, settings } from './schema'
import type * as schema from './schema'
import { rebuildVerseFtsForTranslation } from './scriptureFts'

function rebuildVerseFtsSafe(translationId: string): void {
  try {
    rebuildVerseFtsForTranslation(translationId)
  } catch (err) {
    console.warn(`[scripture_fts] verse rebuild failed for ${translationId}:`, err)
  }
}

export const DEFAULT_DERIVATION_BATCH_SIZE = 500

export type VerseTextDerivationStatus = 'pending' | 'in_progress' | 'complete'

export interface VerseTextDerivationProgress {
  lastRowid: number
  status: VerseTextDerivationStatus
  derived: number
  processed: number
}

export interface DerivationBatchResult {
  processed: number
  derived: number
  complete: boolean
}

export interface TranslationDerivationStatus {
  translationId: string
  status: VerseTextDerivationStatus
  lastRowid: number
  derived: number
  pending: number
}

function progressSettingKey(translationId: string): string {
  return `verse_text_derivation:${translationId}`
}

export function resetTranslationDerivationProgress(translationId: string): void {
  const db = getDb()
  db.delete(settings)
    .where(eq(settings.key, progressSettingKey(translationId)))
    .run()
}

function readProgress(translationId: string): VerseTextDerivationProgress {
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
      derived: 0,
      processed: 0
    }
  }

  return JSON.parse(entry.value) as VerseTextDerivationProgress
}

function writeProgress(
  db: BetterSQLite3Database<typeof schema>,
  translationId: string,
  progress: VerseTextDerivationProgress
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
        or(isNull(bibleVerses.normalizedText), isNull(bibleVerses.searchText))
      )
    )
    .get()
  return row?.count ?? 0
}

function deriveColumns(rawText: string): { normalizedText: string; searchText: string } {
  const normalizedText = normalizeVerseText(rawText)
  return {
    normalizedText,
    searchText: toSearchText(normalizedText)
  }
}

export function deriveTranslation(
  translationId: string,
  batchSize: number = DEFAULT_DERIVATION_BATCH_SIZE,
  options?: { force?: boolean }
): DerivationBatchResult {
  const force = options?.force ?? false
  const db = getDb()
  const progress = readProgress(translationId)

  if (!force) {
    const pendingBefore = countPendingRows(db, translationId)
    if (pendingBefore === 0) {
      if (progress.status !== 'complete') {
        writeProgress(db, translationId, { ...progress, status: 'complete' })
      }
      return { processed: 0, derived: 0, complete: true }
    }
  }

  const batch = db
    .select({
      rowid: sql<number>`rowid`.as('rowid'),
      id: bibleVerses.id,
      text: bibleVerses.text
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, translationId),
        sql`rowid > ${progress.lastRowid}`,
        force ? sql`1 = 1` : or(isNull(bibleVerses.normalizedText), isNull(bibleVerses.searchText))
      )
    )
    .orderBy(sql`rowid`)
    .limit(batchSize)
    .all()

  if (batch.length === 0) {
    if (force) {
      writeProgress(db, translationId, { ...progress, status: 'complete' })
      rebuildVerseFtsSafe(translationId)
      return { processed: 0, derived: 0, complete: true }
    }

    const pending = countPendingRows(db, translationId)
    if (pending > 0 && progress.lastRowid > 0) {
      writeProgress(db, translationId, {
        ...progress,
        lastRowid: 0,
        status: 'in_progress'
      })
      return deriveTranslation(translationId, batchSize, options)
    }

    writeProgress(db, translationId, { ...progress, status: 'complete' })
    rebuildVerseFtsSafe(translationId)
    return { processed: 0, derived: 0, complete: true }
  }

  let batchDerived = 0
  let maxRowid = progress.lastRowid

  db.transaction((tx) => {
    for (const row of batch) {
      maxRowid = Math.max(maxRowid, row.rowid)
      const derived = deriveColumns(row.text)
      tx.update(bibleVerses)
        .set({
          normalizedText: derived.normalizedText,
          searchText: derived.searchText
        })
        .where(eq(bibleVerses.id, row.id))
        .run()
      batchDerived += 1
    }

    const pendingAfterBatch = force ? 0 : countPendingRows(tx, translationId)
    writeProgress(tx, translationId, {
      lastRowid: maxRowid,
      status:
        force && batch.length < batchSize
          ? 'complete'
          : pendingAfterBatch === 0
            ? 'complete'
            : 'in_progress',
      derived: progress.derived + batchDerived,
      processed: progress.processed + batch.length
    })
  })

  const complete = force ? batch.length < batchSize : countPendingRows(db, translationId) === 0

  if (complete) {
    rebuildVerseFtsSafe(translationId)
  }

  return {
    processed: batch.length,
    derived: batchDerived,
    complete
  }
}

export function rederiveVerseText(
  translationId: string,
  batchSize: number = DEFAULT_DERIVATION_BATCH_SIZE
): DerivationBatchResult {
  resetTranslationDerivationProgress(translationId)
  return deriveTranslationUntilComplete(translationId, batchSize, { force: true })
}

export function getDerivationStatus(): TranslationDerivationStatus[] {
  const db = getDb()
  const translations = db.select({ id: bibleTranslations.id }).from(bibleTranslations).all()

  return translations.map(({ id: translationId }) => {
    const progress = readProgress(translationId)
    const pending = countPendingRows(db, translationId)
    const status: VerseTextDerivationStatus = pending === 0 ? 'complete' : progress.status

    return {
      translationId,
      status,
      lastRowid: progress.lastRowid,
      derived: progress.derived,
      pending
    }
  })
}

export function deriveTranslationUntilComplete(
  translationId: string,
  batchSize: number = DEFAULT_DERIVATION_BATCH_SIZE,
  options?: { force?: boolean }
): DerivationBatchResult {
  let lastResult: DerivationBatchResult = {
    processed: 0,
    derived: 0,
    complete: false
  }

  while (!lastResult.complete) {
    lastResult = deriveTranslation(translationId, batchSize, options)
    if (lastResult.processed === 0) {
      break
    }
  }

  return lastResult
}
