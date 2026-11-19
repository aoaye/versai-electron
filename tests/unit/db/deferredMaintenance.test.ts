import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

let mockUserDataDir = ''
let shouldThrowOnMigrate = false

jest.mock('drizzle-orm/better-sqlite3/migrator', () => {
  const actual = jest.requireActual('drizzle-orm/better-sqlite3/migrator') as {
    migrate: (...args: unknown[]) => void
  }
  return {
    ...actual,
    migrate: (...args: unknown[]) => {
      if (shouldThrowOnMigrate) {
        throw new Error('corrupt migration')
      }
      return actual.migrate(...args)
    }
  }
})

jest.mock('electron', () => ({
  app: {
    getPath: (name: string) => {
      if (name === 'userData') return mockUserDataDir
      return os.tmpdir()
    },
    isPackaged: false
  }
}))

jest.mock('../../../src/db/seedCanonicalScripture', () => ({
  seedCanonicalScripture: jest.fn()
}))

jest.mock('../../../src/db/seedVerseAlignments', () => ({
  seedVerseAlignments: jest.fn()
}))

jest.mock('../../../src/db/seedBookAliases', () => ({
  seedBookAliases: jest.fn()
}))

import {
  closeDatabase,
  getDb,
  getSqlite,
  initDatabase,
  isDatabaseInitialized
} from '../../../src/db/db'
import { getSongCanonicalMigrationProgress } from '../../../src/db/migrateSongsCanonical'
import { songs } from '../../../src/db/schema'
import {
  awaitDeferredDbMaintenanceForTests,
  resetDeferredDbMaintenanceForTests,
  startDeferredDbMaintenance
} from '../../../src/main/dbMaintenanceDriver'

describe('initDatabase deferred maintenance (CLN-13)', () => {
  beforeEach(() => {
    shouldThrowOnMigrate = false
    closeDatabase()
    resetDeferredDbMaintenanceForTests()
    mockUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'versai-defer-db-'))
  })

  afterEach(() => {
    shouldThrowOnMigrate = false
    closeDatabase()
    resetDeferredDbMaintenanceForTests()
    if (mockUserDataDir) {
      fs.rmSync(mockUserDataDir, { recursive: true, force: true })
      mockUserDataDir = ''
    }
  })

  it('skips song canonical backfill and FTS population when deferMaintenance is true until driver runs', async () => {
    initDatabase({ deferMaintenance: true })

    const db = getDb()
    const sqlite = getSqlite()

    const seededSongs = db.select().from(songs).all()
    expect(seededSongs.length).toBeGreaterThan(0)
    expect(seededSongs.every((song) => song.latestVersionId === null)).toBe(true)
    expect(getSongCanonicalMigrationProgress().status).toBe('pending')

    const ftsBefore = sqlite.prepare('SELECT COUNT(*) AS c FROM songs_fts').get() as { c: number }
    expect(ftsBefore.c).toBe(0)

    startDeferredDbMaintenance()
    await awaitDeferredDbMaintenanceForTests()

    expect(getSongCanonicalMigrationProgress().status).toBe('complete')
    const afterSongs = db.select().from(songs).all()
    expect(afterSongs.every((song) => typeof song.latestVersionId === 'string')).toBe(true)

    const ftsAfter = sqlite.prepare('SELECT COUNT(*) AS c FROM songs_fts').get() as { c: number }
    expect(ftsAfter.c).toBe(seededSongs.length)
  }, 15_000)

  it('leaves isDatabaseInitialized false if migrate throws during initDatabase', () => {
    shouldThrowOnMigrate = true
    expect(() => initDatabase({ deferMaintenance: true })).toThrow('corrupt migration')
    expect(isDatabaseInitialized()).toBe(false)
  })
})
