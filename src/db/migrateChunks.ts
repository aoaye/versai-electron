import { and, eq, gt, isNotNull, sql } from 'drizzle-orm'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import {
  DEFAULT_CHUNK_PROFILE,
  DESIGNATED_PIVOT_ID,
  type ChunkType,
  type VerseRecord
} from '../shared/retrieval/types'
import { generateChunks, isChunkType } from '../main/retrieval/chunkGenerator'
import { getDb } from './db'
import { bibleTranslations, bibleVerses, canonicalTexts, retrievalChunks, settings } from './schema'
import type * as schema from './schema'
import { rebuildChunkFtsForPivot, deleteScriptureFtsChunksForPivot } from './scriptureFts'

export const DEFAULT_CHUNK_BOOK_BATCH = 1

export type ChunkGenerationStatus = 'pending' | 'in_progress' | 'complete'

export interface ChunkGenerationProgress {
  lastBookNumber: number
  status: ChunkGenerationStatus
  chunkCount: number
  canonicalTextCount: number
  processedBooks: number
  types: ChunkType[]
}

export interface ChunkGenerationBatchResult {
  processedBooks: number
  chunkCount: number
  complete: boolean
}

export interface PivotChunkGenerationStatus {
  pivotId: string
  status: ChunkGenerationStatus
  lastBookNumber: number
  chunkCount: number
  canonicalTextCount: number
  processedBooks: number
  pendingBooks: number
  types: ChunkType[]
}

function progressSettingKey(pivotId: string): string {
  return `chunk_generation:${pivotId}`
}

function normalizeTypes(types: readonly string[] | undefined): ChunkType[] {
  const requested = types?.filter(isChunkType) ?? []
  return requested.length > 0 ? [...new Set(requested)] : [...DEFAULT_CHUNK_PROFILE]
}

function readProgress(pivotId: string): ChunkGenerationProgress {
  const db = getDb()
  const entry = db
    .select()
    .from(settings)
    .where(eq(settings.key, progressSettingKey(pivotId)))
    .get()
  if (!entry) {
    return {
      lastBookNumber: 0,
      status: 'pending',
      chunkCount: 0,
      canonicalTextCount: 0,
      processedBooks: 0,
      types: [...DEFAULT_CHUNK_PROFILE]
    }
  }
  const parsed = JSON.parse(entry.value) as ChunkGenerationProgress
  return {
    ...parsed,
    types: normalizeTypes(parsed.types)
  }
}

function writeProgress(
  db: BetterSQLite3Database<typeof schema>,
  pivotId: string,
  progress: ChunkGenerationProgress
): void {
  db.insert(settings)
    .values({ key: progressSettingKey(pivotId), value: JSON.stringify(progress) })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: JSON.stringify(progress) }
    })
    .run()
}

function loadBookVerses(
  pivotId: string,
  bookNumber: number,
  languageTag: string | null
): VerseRecord[] {
  const db = getDb()
  const rows = db
    .select({
      canonicalVerseId: bibleVerses.canonicalVerseId,
      text: bibleVerses.text,
      normalizedText: bibleVerses.normalizedText
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, pivotId),
        eq(bibleVerses.bookNumber, bookNumber),
        isNotNull(bibleVerses.canonicalVerseId)
      )
    )
    .all()

  return rows.flatMap((row) => {
    if (!row.canonicalVerseId) {
      return []
    }
    return [
      {
        canonicalVerseId: row.canonicalVerseId,
        rawText: row.text,
        normalizedText: row.normalizedText,
        pivotId,
        languageTag
      }
    ]
  })
}

function markChunkGenerationComplete(
  db: BetterSQLite3Database<typeof schema>,
  pivotId: string,
  progress: ChunkGenerationProgress
): void {
  progress.status = 'complete'
  writeProgress(db, pivotId, progress)
  try {
    rebuildChunkFtsForPivot(pivotId)
  } catch (err) {
    console.warn(`[scripture_fts] chunk rebuild failed for ${pivotId}:`, err)
  }
}

function persistChunks(
  db: BetterSQLite3Database<typeof schema>,
  chunks: ReturnType<typeof generateChunks>
): { chunkCount: number; canonicalTextCount: number } {
  const now = new Date()
  let insertedChunks = 0
  let insertedTexts = 0

  db.transaction((tx) => {
    for (const chunk of chunks) {
      const textInsert = tx
        .insert(canonicalTexts)
        .values({
          id: chunk.contentHash,
          normalizedText: chunk.text,
          searchText: chunk.searchText,
          contentHash: chunk.contentHash
        })
        .onConflictDoNothing()
        .run()
      insertedTexts += textInsert.changes

      const startSegment = chunk.startSegmentIndex ?? -1
      const endSegment = chunk.endSegmentIndex ?? -1
      const chunkInsert = tx
        .insert(retrievalChunks)
        .values({
          id: chunk.id,
          canonicalTextId: chunk.contentHash,
          chunkType: chunk.chunkType,
          pivotId: chunk.pivotId,
          startVerseId: chunk.startVerseId,
          endVerseId: chunk.endVerseId,
          startSegmentIndex: startSegment,
          endSegmentIndex: endSegment,
          createdAt: now
        })
        .onConflictDoNothing()
        .run()
      insertedChunks += chunkInsert.changes
    }
  })

  return { chunkCount: insertedChunks, canonicalTextCount: insertedTexts }
}

function countPendingBooks(pivotId: string, lastBookNumber: number): number {
  const db = getDb()
  const row = db
    .select({
      count: sql<number>`count(distinct ${bibleVerses.bookNumber})`
    })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, pivotId),
        isNotNull(bibleVerses.canonicalVerseId),
        gt(bibleVerses.bookNumber, lastBookNumber)
      )
    )
    .get()
  return Number(row?.count ?? 0)
}

function countUnmappedVerses(pivotId: string): number {
  const db = getDb()
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(bibleVerses)
    .where(
      and(eq(bibleVerses.translationId, pivotId), sql`${bibleVerses.canonicalVerseId} is null`)
    )
    .get()
  return Number(row?.count ?? 0)
}

function nextBookNumber(pivotId: string, lastBookNumber: number): number | null {
  const db = getDb()
  const row = db
    .select({ bookNumber: bibleVerses.bookNumber })
    .from(bibleVerses)
    .where(
      and(
        eq(bibleVerses.translationId, pivotId),
        isNotNull(bibleVerses.canonicalVerseId),
        gt(bibleVerses.bookNumber, lastBookNumber)
      )
    )
    .groupBy(bibleVerses.bookNumber)
    .orderBy(bibleVerses.bookNumber)
    .limit(1)
    .get()
  return row?.bookNumber ?? null
}

export function resetChunkGeneration(pivotId: string = DESIGNATED_PIVOT_ID): void {
  const db = getDb()
  db.delete(retrievalChunks).where(eq(retrievalChunks.pivotId, pivotId)).run()
  db.delete(settings)
    .where(eq(settings.key, progressSettingKey(pivotId)))
    .run()
  try {
    deleteScriptureFtsChunksForPivot(pivotId)
  } catch (err) {
    console.warn(`[scripture_fts] chunk FTS clear failed for ${pivotId}:`, err)
  }
}

export function generateChunksForPivot(
  pivotId: string = DESIGNATED_PIVOT_ID,
  types: readonly ChunkType[] = DEFAULT_CHUNK_PROFILE,
  bookLimit: number = DEFAULT_CHUNK_BOOK_BATCH
): ChunkGenerationBatchResult {
  const db = getDb()
  const translation = db
    .select()
    .from(bibleTranslations)
    .where(eq(bibleTranslations.id, pivotId))
    .get()
  if (!translation) {
    writeProgress(db, pivotId, {
      lastBookNumber: 0,
      status: 'pending',
      chunkCount: 0,
      canonicalTextCount: 0,
      processedBooks: 0,
      types: normalizeTypes(types)
    })
    return { processedBooks: 0, chunkCount: 0, complete: true }
  }

  let progress = readProgress(pivotId)
  const normalized = normalizeTypes(types)
  if (progress.types.join(',') !== normalized.join(',')) {
    resetChunkGeneration(pivotId)
    progress = readProgress(pivotId)
    progress.types = normalized
  }

  // Rescan from the first book when waiting on backfill or restarting after it.
  // Newly mapped verses in earlier books would otherwise be skipped by a monotonic cursor.
  if (progress.status === 'pending') {
    progress.lastBookNumber = 0
    progress.processedBooks = 0
  }

  progress.status = 'in_progress'
  writeProgress(db, pivotId, progress)

  const waitingOnBackfill =
    nextBookNumber(pivotId, progress.lastBookNumber) === null && countUnmappedVerses(pivotId) > 0
  if (waitingOnBackfill) {
    progress.status = 'pending'
    writeProgress(db, pivotId, progress)
    return { processedBooks: 0, chunkCount: 0, complete: true }
  }

  let processedBooks = 0
  let chunkCount = 0
  while (processedBooks < bookLimit) {
    const bookNumber = nextBookNumber(pivotId, progress.lastBookNumber)
    if (bookNumber === null) {
      if (countUnmappedVerses(pivotId) > 0) {
        progress.status = 'pending'
        writeProgress(db, pivotId, progress)
        return { processedBooks, chunkCount, complete: true }
      }
      markChunkGenerationComplete(db, pivotId, progress)
      return { processedBooks, chunkCount, complete: true }
    }

    const verses = loadBookVerses(pivotId, bookNumber, translation.languageTag)
    const generated = generateChunks(verses, { types: normalized })
    const inserted = persistChunks(db, generated)
    progress.lastBookNumber = bookNumber
    progress.processedBooks += 1
    progress.chunkCount += inserted.chunkCount
    progress.canonicalTextCount += inserted.canonicalTextCount
    processedBooks += 1
    chunkCount += inserted.chunkCount
    writeProgress(db, pivotId, progress)
  }

  const noMappedBooksLeft = countPendingBooks(pivotId, progress.lastBookNumber) === 0
  if (noMappedBooksLeft) {
    if (countUnmappedVerses(pivotId) > 0) {
      progress.status = 'pending'
      writeProgress(db, pivotId, progress)
      return { processedBooks, chunkCount, complete: true }
    }
    markChunkGenerationComplete(db, pivotId, progress)
    return { processedBooks, chunkCount, complete: true }
  }
  return { processedBooks, chunkCount, complete: false }
}

export function generateChunksUntilComplete(
  pivotId: string = DESIGNATED_PIVOT_ID,
  types: readonly ChunkType[] = DEFAULT_CHUNK_PROFILE
): void {
  let result = generateChunksForPivot(pivotId, types, DEFAULT_CHUNK_BOOK_BATCH)
  while (!result.complete) {
    result = generateChunksForPivot(pivotId, types, DEFAULT_CHUNK_BOOK_BATCH)
  }
}

export function getChunkGenerationStatus(
  pivotId: string = DESIGNATED_PIVOT_ID
): PivotChunkGenerationStatus {
  const progress = readProgress(pivotId)
  return {
    pivotId,
    status: progress.status,
    lastBookNumber: progress.lastBookNumber,
    chunkCount: progress.chunkCount,
    canonicalTextCount: progress.canonicalTextCount,
    processedBooks: progress.processedBooks,
    pendingBooks: countPendingBooks(pivotId, progress.lastBookNumber),
    types: progress.types
  }
}
