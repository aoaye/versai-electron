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
import { bibleTranslations } from '../schema'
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

const installing = new Set<string>()

/**
 * Stage mappings in a connection-local temporary table. All asynchronous yields happen
 * before the swap so other actions cannot see partial verses or join a transaction.
 */
export async function installBibleTranslationAsync(
  id: string,
  name: string,
  language: string,
  languageTag: string | null,
  verses: ParsedVerse[],
  onProgress: (progress: number) => void
): Promise<void> {
  if (!id.trim() || !verses.length)
    throw new Error('A translation needs an ID and at least one verse.')
  if (installing.has(id)) throw new Error('This translation is already being installed.')
  const sqlite = getSqlite()
  const db = getDb()
  const abbreviationLanguageTag = resolveAliasLanguageTag(languageTag)
  const stage = 'bible_import_' + randomUUID().replaceAll('-', '')
  installing.add(id)
  try {
    sqlite.exec(`CREATE TEMP TABLE ${stage} (
       id TEXT PRIMARY KEY NOT NULL, book_number INTEGER NOT NULL, chapter INTEGER NOT NULL,
       verse INTEGER NOT NULL, text TEXT NOT NULL, canonical_verse_id TEXT,
       exception_id TEXT, reason TEXT, book_name TEXT, book_abbreviation TEXT
    )`)
    const insert = sqlite.prepare(`INSERT INTO ${stage} VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const legacy = bibleVersesHasLegacyBookColumns(sqlite)
    const prepareBatch = sqlite.transaction((batch: ParsedVerse[]) => {
      for (const verse of batch) {
        const { bookNumber, chapter, text } = verse
        const canonical = resolveCanonicalVerseId(bookNumber, chapter, verse.verse)
        insert.run(
          `${id}-${bookNumber}-${chapter}-${verse.verse}`,
          bookNumber,
          chapter,
          verse.verse,
          text,
          canonical.ok ? canonical.canonicalVerseId : null,
          canonical.ok ? null : randomUUID(),
          canonical.ok ? null : canonical.reason,
          legacy ? getBookDisplayNameForNumber(bookNumber, abbreviationLanguageTag) : null,
          legacy ? getBookAbbreviationForNumber(bookNumber, abbreviationLanguageTag) : null
        )
      }
    })
    const batchSize = 400
    for (let i = 0; i < verses.length; i += batchSize) {
      prepareBatch(verses.slice(i, i + batchSize))
      onProgress(Math.min(99, Math.floor(((i + batchSize) * 100) / verses.length)))
      await new Promise<void>((resolve) => setImmediate(resolve))
    }

    // A concurrent install can finish the legacy migration while we yield.
    const extra = bibleVersesHasLegacyBookColumns(sqlite) ? ', book_name, book_abbreviation' : ''
    const columns = 'book_number, chapter, verse, text, canonical_verse_id' + extra
    sqlite.transaction(() => {
      resetTranslationDerivationProgress(id)
      deleteScriptureFtsByTranslation(id)
      db.delete(bibleTranslations).where(eq(bibleTranslations.id, id)).run()
      db.insert(bibleTranslations)
        .values({ id, name, language, languageTag, createdAt: new Date(), updatedAt: new Date() })
        .run()
      sqlite
        .prepare(
          `INSERT INTO bible_verses (id,translation_id,${columns})
                       SELECT id,?,${columns} FROM ${stage}`
        )
        .run(id)
      sqlite
        .prepare(
          `INSERT INTO verse_map_exceptions
        (id, translation_id,bible_verse_id,book_number,chapter,verse,reason,created_at)
        SELECT exception_id,?,id,book_number,chapter,verse,reason,? FROM ${stage} WHERE reason IS NOT NULL`
        )
        .run(id, Math.floor(Date.now() / 1000))
      rebuildVerseFtsForTranslation(id)
    })()
    if (extra) {
      // Schema maintenance runs outside the install transaction because it toggles foreign keys.
      try {
        const cleanup = finalizeCanonicalBibleVersesCleanup()
        if (cleanup.blockers?.length)
          console.warn(
            `[canonical-cleanup] ${cleanup.blockers.length} blocker(s) remain after installing ${id}`
          )
      } catch (error) {
        console.warn('[canonical-cleanup] Translation installed, cleanup deferred.', error)
      }
    }
    onProgress(100)
  } finally {
    installing.delete(id)
    sqlite.exec(`DROP TABLE IF EXISTS temp.${stage}`)
  }
}
