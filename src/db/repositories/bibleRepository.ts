import { randomUUID } from 'crypto'
import { eq } from 'drizzle-orm'
import { getDb, getSqlite } from '../db'
import {
  bibleVersesHasLegacyBookColumns,
  finalizeCanonicalBibleVersesCleanup
} from '../finalizeCanonicalMigration'
import { resetTranslationDerivationProgress } from '../migrateVerseText'
import { deleteScriptureFtsByTranslation, rebuildVerseFtsForTranslation } from '../scriptureFts'
import { resolveCanonicalVerseId } from '../resolveCanonicalVerseId'
import { bibleTranslations, bibleVerses, verseMapExceptions } from '../schema'
import { resolveAliasLanguageTag } from '../../shared/bookAliasNormalization'
import { ParsedVerse } from '../../main/bibleIO'
import { getBookAbbreviationForNumber, getBookDisplayNameForNumber } from './bookAliasRepository'

export interface BibleTranslationInfo {
  id: string
  name: string
  language: string
  languageTag: string | null
  createdAt: Date
  updatedAt: Date
}

/**
 * Fetch all installed Bible translations.
 */
export async function getInstalledBibles(): Promise<BibleTranslationInfo[]> {
  const db = getDb()
  return db.select().from(bibleTranslations).all()
}

/**
 * Uninstall a Bible translation and delete all its verses (via cascade).
 */
export async function uninstallBible(id: string): Promise<void> {
  const db = getDb()
  resetTranslationDerivationProgress(id)
  try {
    deleteScriptureFtsByTranslation(id)
  } catch (err) {
    console.warn(`[scripture_fts] clear failed for ${id}:`, err)
  }
  db.delete(bibleTranslations).where(eq(bibleTranslations.id, id)).run()
}

/**
 * Installs a Bible translation asynchronously by writing to the database in non-blocking chunks.
 */
export async function installBibleTranslationAsync(
  id: string,
  name: string,
  language: string,
  languageTag: string | null,
  verses: ParsedVerse[],
  onProgress: (progress: number) => void
): Promise<void> {
  const db = getDb()
  const sqlite = getSqlite()
  const writeLegacyBookColumns = bibleVersesHasLegacyBookColumns(sqlite)
  const abbreviationLanguageTag = resolveAliasLanguageTag(languageTag)

  // 1. Delete existing translation if any (clean start)
  resetTranslationDerivationProgress(id)
  try {
    deleteScriptureFtsByTranslation(id)
  } catch (err) {
    console.warn(`[scripture_fts] clear failed for ${id}:`, err)
  }
  db.delete(bibleTranslations).where(eq(bibleTranslations.id, id)).run()

  // 2. Insert the translation header
  db.insert(bibleTranslations)
    .values({
      id,
      name,
      language,
      languageTag,
      createdAt: new Date(),
      updatedAt: new Date()
    })
    .run()

  // 3. Chunk and insert verses asynchronously
  const batchSize = 400 // Safe parameter limit for better-sqlite3 insert statements
  const totalVerses = verses.length

  let currentIndex = 0
  const totalBatches = Math.ceil(totalVerses / batchSize)
  let batchIndex = 0

  const legacyInsert = writeLegacyBookColumns
    ? sqlite.prepare(
        `INSERT INTO bible_verses (
           id, translation_id, book_number, book_name, book_abbreviation,
           chapter, verse, text, canonical_verse_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
    : null

  while (currentIndex < totalVerses) {
    const chunk = verses.slice(currentIndex, currentIndex + batchSize)

    if (legacyInsert) {
      sqlite.transaction(() => {
        for (const verse of chunk) {
          const verseId = `${id}-${verse.bookNumber}-${verse.chapter}-${verse.verse}`
          const canonical = resolveCanonicalVerseId(verse.bookNumber, verse.chapter, verse.verse)
          const canonicalVerseId = canonical.ok ? canonical.canonicalVerseId : null
          legacyInsert.run(
            verseId,
            id,
            verse.bookNumber,
            getBookDisplayNameForNumber(verse.bookNumber, abbreviationLanguageTag),
            getBookAbbreviationForNumber(verse.bookNumber, abbreviationLanguageTag),
            verse.chapter,
            verse.verse,
            verse.text,
            canonicalVerseId
          )
          if (!canonical.ok) {
            db.insert(verseMapExceptions)
              .values({
                id: randomUUID(),
                translationId: id,
                bibleVerseId: verseId,
                bookNumber: verse.bookNumber,
                chapter: verse.chapter,
                verse: verse.verse,
                reason: canonical.reason,
                createdAt: new Date()
              })
              .run()
          }
        }
      })()
    } else {
      db.transaction((tx) => {
        for (const verse of chunk) {
          const verseId = `${id}-${verse.bookNumber}-${verse.chapter}-${verse.verse}`
          const canonical = resolveCanonicalVerseId(
            verse.bookNumber,
            verse.chapter,
            verse.verse,
            tx
          )
          const canonicalVerseId = canonical.ok ? canonical.canonicalVerseId : null
          tx.insert(bibleVerses)
            .values({
              id: verseId,
              translationId: id,
              bookNumber: verse.bookNumber,
              chapter: verse.chapter,
              verse: verse.verse,
              text: verse.text,
              canonicalVerseId
            })
            .run()
          if (!canonical.ok) {
            tx.insert(verseMapExceptions)
              .values({
                id: randomUUID(),
                translationId: id,
                bibleVerseId: verseId,
                bookNumber: verse.bookNumber,
                chapter: verse.chapter,
                verse: verse.verse,
                reason: canonical.reason,
                createdAt: new Date()
              })
              .run()
          }
        }
      })
    }

    currentIndex += batchSize
    batchIndex++

    // Trigger progress update
    const progress = Math.min(Math.round((batchIndex / totalBatches) * 100), 99)
    onProgress(progress)

    // Yield control back to the event loop so Electron is not blocked
    await new Promise((resolve) => setImmediate(resolve))
  }

  // Done!
  rebuildVerseFtsForTranslation(id)
  if (writeLegacyBookColumns) {
    const cleanup = finalizeCanonicalBibleVersesCleanup()
    if (cleanup.blockers?.length) {
      console.warn(
        `[canonical-cleanup] still blocked after installing ${id}; ${cleanup.blockers.length} blocker(s) remain`
      )
    }
  }
  onProgress(100)
}
