import { app } from 'electron'
import path from 'path'
import Database from 'better-sqlite3'
import { drizzle, BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { count } from 'drizzle-orm'
import * as schema from './schema'
import { ensureSongsFtsReady } from './songFts'
import { ensureScriptureFtsReady } from './scriptureFts'
import { ensureArchiveChunksFtsReady } from './archiveFts'
import { seedCanonicalScripture } from './seedCanonicalScripture'
import { seedVerseAlignments } from './seedVerseAlignments'
import { seedBookAliases } from './seedBookAliases'
import { finalizeCanonicalBibleVersesCleanup } from './finalizeCanonicalMigration'
import { ensureSongsCanonicalMigrated } from './migrateSongsCanonical'
import { sqliteDatabaseOptions } from './sqliteNativeBinding'

let dbInstance: BetterSQLite3Database<typeof schema> | null = null
let sqliteInstance: Database.Database | null = null

function seedDatabaseIfEmpty(db: BetterSQLite3Database<typeof schema>): void {
  try {
    const songCountResult = db.select({ count: count() }).from(schema.songs).get()
    const songCount = songCountResult ? songCountResult.count : 0

    if (songCount === 0) {
      console.log('Database has 0 songs. Seeding default songs...')

      const seedSongs = [
        {
          id: 'song-seed-amazing-grace',
          title: 'Amazing Grace',
          artist: 'John Newton',
          composer: 'Traditional',
          lyrics: `Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.\n\n'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed.\n\nThrough many dangers, toils, and snares,\nI have already come;\n'Tis grace hath brought me safe thus far,\nAnd grace will lead me home.\n\nWhen we've been there ten thousand years,\nBright shining as the sun,\nWe've no less days to sing God's praise\nThan when we first begun.`,
          verseArrangement: 'V1 V2 V3 V4',
          isFavorite: true,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: 'song-seed-how-great-thou-art',
          title: 'How Great Thou Art',
          artist: 'Carl Boberg',
          composer: 'Stuart K. Hine',
          lyrics: `O Lord my God, when I in awesome wonder\nConsider all the worlds Thy hands have made;\nI see the stars, I hear the rolling thunder,\nThy power throughout the universe displayed.\n\nThen sings my soul, my Savior God, to Thee,\nHow great Thou art! How great Thou art!\nThen sings my soul, my Savior God, to Thee,\nHow great Thou art! How great Thou art!\n\nWhen Christ shall come with shout of acclamation\nAnd take me home, what joy shall fill my heart!\nThen I shall bow in humble adoration,\nAnd there proclaim, "My God, how great Thou art!"`,
          verseArrangement: 'V1 C V2 C',
          isFavorite: false,
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          id: 'song-seed-be-thou-my-vision',
          title: 'Be Thou My Vision',
          artist: 'Eleanor Hull',
          composer: 'Traditional Irish',
          lyrics: `Be Thou my Vision, O Lord of my heart;\nNaught be all else to me, save that Thou art.\nThou my best Thought, by day or by night,\nWaking or sleeping, Thy presence my light.\n\nBe Thou my Wisdom, and Thou my true Word;\nI ever with Thee and Thou with me, Lord.\nThou my great Father, I Thy true son;\nThou in me dwelling, and I with Thee one.\n\nRiches I heed not, nor man's empty praise,\nThou mine Inheritance, now and always:\nThou and Thou only, first in my heart,\nHigh King of Heaven, my Treasure Thou art.`,
          verseArrangement: 'V1 V2 V3',
          isFavorite: false,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ]

      const seedTags = [
        { id: 'tag-seed-hymn', name: 'Hymn', createdAt: new Date() },
        { id: 'tag-seed-grace', name: 'Grace', createdAt: new Date() },
        { id: 'tag-seed-worship', name: 'Worship', createdAt: new Date() },
        { id: 'tag-seed-praise', name: 'Praise', createdAt: new Date() }
      ]

      const seedSongTags = [
        { songId: 'song-seed-amazing-grace', tagId: 'tag-seed-hymn' },
        { songId: 'song-seed-amazing-grace', tagId: 'tag-seed-grace' },
        { songId: 'song-seed-how-great-thou-art', tagId: 'tag-seed-hymn' },
        { songId: 'song-seed-how-great-thou-art', tagId: 'tag-seed-praise' },
        { songId: 'song-seed-be-thou-my-vision', tagId: 'tag-seed-hymn' },
        { songId: 'song-seed-be-thou-my-vision', tagId: 'tag-seed-worship' }
      ]

      db.transaction((tx) => {
        for (const t of seedTags) {
          tx.insert(schema.tags).values(t).run()
        }
        for (const s of seedSongs) {
          tx.insert(schema.songs).values(s).run()
        }
        for (const st of seedSongTags) {
          tx.insert(schema.songTags).values(st).run()
        }
      })
      console.log('Seeding completed successfully!')
    }
  } catch (error) {
    console.error('Failed to seed database:', error)
  }
}

export interface InitDatabaseOptions {
  /**
   * When true, defer non-critical canonical cleanup/backfill and FTS parity checks
   * until after the renderer is interactive.
   */
  deferMaintenance?: boolean
}

export function runCanonicalBibleVersesCleanupWithLogging(): void {
  try {
    const canonicalCleanup = finalizeCanonicalBibleVersesCleanup()
    if (canonicalCleanup.blockers?.length) {
      const details = canonicalCleanup.blockers
        .map(
          (blocker) =>
            `${blocker.kind}: ${blocker.translationId} ${blocker.bookNumber}:${blocker.chapter}:${blocker.verse} (${blocker.bibleVerseId})`
        )
        .join('\n')
      console.error(
        `[canonical-cleanup] refused destructive rebuild; leaving legacy book columns in place.\n${details}`
      )
    } else if (canonicalCleanup.applied) {
      console.log('[canonical-cleanup] removed bible_verses book_name / book_abbreviation columns')
    }
  } catch (err) {
    console.warn('Failed to finalize canonical bible verses cleanup:', err)
  }
}

export function runDeferredDatabaseMaintenanceSync(): void {
  runCanonicalBibleVersesCleanupWithLogging()

  try {
    ensureSongsCanonicalMigrated()
  } catch (err) {
    console.warn('Failed to migrate songs to canonical model:', err)
  }

  // Ensure FTS5 song index exists and is populated (VRS-066)
  try {
    ensureSongsFtsReady()
  } catch (err) {
    console.warn('Failed to initialize songs_fts:', err)
  }

  try {
    ensureScriptureFtsReady()
  } catch (err) {
    console.warn('Failed to initialize scripture_fts:', err)
  }

  try {
    ensureArchiveChunksFtsReady()
  } catch (err) {
    console.warn('Failed to initialize archive_chunks_fts:', err)
  }
}

export function databaseMigrationsFolder(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'migrations')
    : path.join(__dirname, '../../src/db/migrations')
}

export function initDatabase(options?: InitDatabaseOptions): BetterSQLite3Database<typeof schema> {
  if (dbInstance) return dbInstance

  const dbPath = path.join(app.getPath('userData'), 'database.db')
  const sqlite = new Database(dbPath, sqliteDatabaseOptions({ packaged: app.isPackaged }))

  try {
    // Enable foreign keys
    sqlite.pragma('foreign_keys = ON')

    // Initialize Drizzle ORM
    const db = drizzle(sqlite, { schema })

    // Run programmatic migrations before publishing dbInstance
    migrate(db, { migrationsFolder: databaseMigrationsFolder() })

    sqliteInstance = sqlite
    dbInstance = db
  } catch (error) {
    sqliteInstance = null
    dbInstance = null
    try {
      sqlite.close()
    } catch {
      // ignore close failure on failed init
    }
    throw error
  }

  // Seed canonical scripture reference data (VRS-107)
  try {
    seedCanonicalScripture(dbInstance)
  } catch (err) {
    console.warn('Failed to seed canonical scripture data:', err)
  }

  try {
    seedVerseAlignments(dbInstance)
  } catch (err) {
    console.warn('Failed to seed verse alignment data:', err)
  }

  try {
    seedBookAliases(dbInstance)
  } catch (err) {
    console.warn('Failed to seed book alias data:', err)
  }

  // Seed default data if database is empty
  seedDatabaseIfEmpty(dbInstance)

  if (options?.deferMaintenance !== true) {
    runDeferredDatabaseMaintenanceSync()
  }

  return dbInstance
}

export function isDatabaseInitialized(): boolean {
  return dbInstance !== null
}

export function getDb(): BetterSQLite3Database<typeof schema> {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.')
  }
  return dbInstance
}

export function setDbInstance(db: BetterSQLite3Database<typeof schema>): void {
  dbInstance = db
}

export function setSqliteInstance(sqlite: Database.Database): void {
  sqliteInstance = sqlite
}

export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.')
  }
  return sqliteInstance
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    sqliteInstance.close()
    sqliteInstance = null
    dbInstance = null
  }
}
