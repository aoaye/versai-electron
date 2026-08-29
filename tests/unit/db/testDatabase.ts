import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import path from 'path'
import * as schema from '../../../src/db/schema'
import { seedCanonicalScripture } from '../../../src/db/seedCanonicalScripture'
import { seedBookAliases } from '../../../src/db/seedBookAliases'
import { seedVerseAlignments } from '../../../src/db/seedVerseAlignments'
import { finalizeCanonicalBibleVersesCleanup } from '../../../src/db/finalizeCanonicalMigration'
import { setDbInstance, setSqliteInstance } from '../../../src/db/db'
import { sqliteDatabaseOptions } from '../../../src/db/sqliteNativeBinding'

const migrationsFolder = path.join(__dirname, '../../../src/db/migrations')

let activeSqlite: Database.Database | null = null

export function insertSampleKjvVerse(db: ReturnType<typeof drizzle<typeof schema>>): void {
  const now = new Date()
  db.insert(schema.bibleTranslations)
    .values({
      id: 'KJV',
      name: 'King James Version',
      language: 'English',
      createdAt: now,
      updatedAt: now
    })
    .run()
  db.insert(schema.bibleVerses)
    .values({
      id: 'KJV-43-3-16',
      translationId: 'KJV',
      bookNumber: 43,
      chapter: 3,
      verse: 16,
      text: 'For God so loved the world',
      canonicalVerseId: 'JHN.3.16'
    })
    .run()
}

export function createTestDatabase(options?: {
  seedCanonical?: boolean
  preexistingBible?: boolean
  finalizeCanonical?: boolean
}): ReturnType<typeof drizzle<typeof schema>> {
  const seedCanonical = options?.seedCanonical ?? true
  const preexistingBible = options?.preexistingBible ?? false
  const finalizeCanonical = options?.finalizeCanonical ?? true

  closeActiveTestDatabase()

  const sqlite = new Database(':memory:', sqliteDatabaseOptions())
  sqlite.pragma('foreign_keys = ON')
  const db = drizzle(sqlite, { schema })
  activeSqlite = sqlite
  setDbInstance(db)
  setSqliteInstance(sqlite)
  migrate(db, { migrationsFolder })

  if (seedCanonical) {
    seedCanonicalScripture(db)
    seedVerseAlignments(db)
    seedBookAliases(db)
  }

  if (finalizeCanonical) {
    finalizeCanonicalBibleVersesCleanup()
  }
  if (preexistingBible) {
    insertSampleKjvVerse(db)
  }
  return db
}

export function closeActiveTestDatabase(): void {
  if (activeSqlite) {
    activeSqlite.close()
    activeSqlite = null
  }
}

/** @deprecated Use closeActiveTestDatabase */
export function closeTestDatabase(sqlite: Database.Database): void {
  sqlite.close()
  if (activeSqlite === sqlite) {
    activeSqlite = null
  }
}

export function getActiveTestSqlite(): Database.Database | null {
  return activeSqlite
}
