import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { resetTranslationBackfillProgress } from '../migrateCanonicalVerses'
import { resetTranslationDerivationProgress } from '../migrateVerseText'
import { deleteScriptureFtsByTranslation } from '../scriptureFts'
import { bibleTranslations, bibleVerses } from '../schema'
import { getBookAbbreviationForNumber } from './bookAliasRepository'
import { resolveAliasLanguageTag } from '../../shared/bookAliasNormalization'
import { ParsedVerse } from '../../main/bibleIO'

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
  resetTranslationBackfillProgress(id)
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

  // 1. Delete existing translation if any (clean start)
  resetTranslationBackfillProgress(id)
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

  const abbreviationLanguageTag = resolveAliasLanguageTag(languageTag)

  while (currentIndex < totalVerses) {
    const chunk = verses.slice(currentIndex, currentIndex + batchSize)

    // Write this chunk inside a quick transaction
    db.transaction((tx) => {
      for (const verse of chunk) {
        tx.insert(bibleVerses)
          .values({
            id: `${id}-${verse.bookNumber}-${verse.chapter}-${verse.verse}`,
            translationId: id,
            bookNumber: verse.bookNumber,
            bookName: verse.bookName,
            bookAbbreviation: getBookAbbreviationForNumber(
              verse.bookNumber,
              abbreviationLanguageTag
            ),
            chapter: verse.chapter,
            verse: verse.verse,
            text: verse.text
          })
          .run()
      }
    })

    currentIndex += batchSize
    batchIndex++

    // Trigger progress update
    const progress = Math.min(Math.round((batchIndex / totalBatches) * 100), 99)
    onProgress(progress)

    // Yield control back to the event loop so Electron is not blocked
    await new Promise((resolve) => setImmediate(resolve))
  }

  // Done!
  onProgress(100)
}
