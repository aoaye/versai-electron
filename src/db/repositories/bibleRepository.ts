import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { resetTranslationBackfillProgress } from '../migrateCanonicalVerses'
import { resetTranslationDerivationProgress } from '../migrateVerseText'
import { bibleTranslations, bibleVerses } from '../schema'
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
  db.delete(bibleTranslations).where(eq(bibleTranslations.id, id)).run()
}

/**
 * Helper to get standard 3-letter abbreviation of a book number.
 */
function getBookAbbreviation(bookNumber: number, fallback: string): string {
  // Pre-mapping of standard standard codes
  const abbreviations = [
    'GEN',
    'EXO',
    'LEV',
    'NUM',
    'DEU',
    'JOS',
    'JDG',
    'RUT',
    '1SA',
    '2SA',
    '1KI',
    '2KI',
    '1CH',
    '2CH',
    'EZR',
    'NEH',
    'EST',
    'JOB',
    'PSA',
    'PRO',
    'ECC',
    'SNG',
    'ISA',
    'JER',
    'LAM',
    'EZK',
    'DAN',
    'HOS',
    'JOL',
    'AMO',
    'OBD',
    'JON',
    'MIC',
    'NAH',
    'HAB',
    'ZEP',
    'HAG',
    'ZEC',
    'MAL',
    'MAT',
    'MRK',
    'LUK',
    'JHN',
    'ACT',
    'ROM',
    '1CO',
    '2CO',
    'GAL',
    'EPH',
    'PHP',
    'COL',
    '1TH',
    '2TH',
    '1TI',
    '2TI',
    'TIT',
    'PHM',
    'HEB',
    'JAS',
    '1PE',
    '2PE',
    '1JN',
    '2JN',
    '3JN',
    'JUD',
    'REV'
  ]
  return abbreviations[bookNumber - 1] || fallback.substring(0, 3).toUpperCase()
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
            bookAbbreviation: getBookAbbreviation(verse.bookNumber, verse.bookName),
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
