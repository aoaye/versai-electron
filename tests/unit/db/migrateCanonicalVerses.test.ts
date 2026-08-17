import fs from 'fs'
import path from 'path'
import { eq, count } from 'drizzle-orm'
import {
  bibleTranslations,
  bibleVerses,
  settings,
  verseMapExceptions
} from '../../../src/db/schema'
import {
  backfillTranslation,
  backfillTranslationUntilComplete,
  getBackfillStatus,
  resetBookNumberCache
} from '../../../src/db/migrateCanonicalVerses'
import { getVersesByRange, searchVerses } from '../../../src/db/repositories/scriptureRepository'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

function insertFixtureVerses(): void {
  const db = getDb()
  const now = new Date()
  db.insert(bibleTranslations)
    .values({
      id: 'KJV',
      name: 'King James Version',
      language: 'English',
      createdAt: now,
      updatedAt: now
    })
    .run()

  const verses = [
    {
      id: 'KJV-1-1-1',
      translationId: 'KJV',
      bookNumber: 1,
      bookName: 'Genesis',
      bookAbbreviation: 'Gen',
      chapter: 1,
      verse: 1,
      text: 'In the beginning'
    },
    {
      id: 'KJV-43-3-16',
      translationId: 'KJV',
      bookNumber: 43,
      bookName: 'John',
      bookAbbreviation: 'Jhn',
      chapter: 3,
      verse: 16,
      text: 'For God so loved the world'
    },
    {
      id: 'KJV-43-3-99',
      translationId: 'KJV',
      bookNumber: 43,
      bookName: 'John',
      bookAbbreviation: 'Jhn',
      chapter: 3,
      verse: 99,
      text: 'This verse does not exist in the spine'
    },
    {
      id: 'KJV-99-1-1',
      translationId: 'KJV',
      bookNumber: 99,
      bookName: 'Unknown',
      bookAbbreviation: 'Unk',
      chapter: 1,
      verse: 1,
      text: 'Unknown book'
    }
  ]

  for (const verse of verses) {
    db.insert(bibleVerses).values(verse).run()
  }
}

function snapshotBackfillState(): {
  mapped: { id: string; canonicalVerseId: string | null }[]
  exceptions: { bibleVerseId: string; reason: string }[]
} {
  const db = getDb()
  return {
    mapped: db
      .select({ id: bibleVerses.id, canonicalVerseId: bibleVerses.canonicalVerseId })
      .from(bibleVerses)
      .orderBy(bibleVerses.id)
      .all(),
    exceptions: db
      .select({ bibleVerseId: verseMapExceptions.bibleVerseId, reason: verseMapExceptions.reason })
      .from(verseMapExceptions)
      .orderBy(verseMapExceptions.bibleVerseId)
      .all()
  }
}

function runUninterruptedFixtureBackfill(): ReturnType<typeof snapshotBackfillState> {
  createTestDatabase({ preexistingBible: false })
  resetBookNumberCache()
  insertFixtureVerses()
  backfillTranslationUntilComplete('KJV', 1)
  const state = snapshotBackfillState()
  closeActiveTestDatabase()
  return state
}

describe('migrateCanonicalVerses', () => {
  beforeEach(() => {
    createTestDatabase({ preexistingBible: false })
    resetBookNumberCache()
    insertFixtureVerses()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('maps every mappable verse onto canonical_verse_id', () => {
    backfillTranslationUntilComplete('KJV', 2)

    const db = getDb()
    const genesis = db.select().from(bibleVerses).where(eq(bibleVerses.id, 'KJV-1-1-1')).get()
    const john = db.select().from(bibleVerses).where(eq(bibleVerses.id, 'KJV-43-3-16')).get()

    expect(genesis?.canonicalVerseId).toBe('GEN.1.1')
    expect(john?.canonicalVerseId).toBe('JHN.3.16')

    const status = getBackfillStatus().find((entry) => entry.translationId === 'KJV')
    expect(status?.status).toBe('complete')
    expect(status?.pending).toBe(0)
  })

  it('quarantines unmappable verses without deleting them', () => {
    backfillTranslationUntilComplete('KJV', 2)

    const db = getDb()
    const missingSpine = db
      .select()
      .from(bibleVerses)
      .where(eq(bibleVerses.id, 'KJV-43-3-99'))
      .get()
    const unknownBook = db.select().from(bibleVerses).where(eq(bibleVerses.id, 'KJV-99-1-1')).get()

    expect(missingSpine?.text).toBe('This verse does not exist in the spine')
    expect(missingSpine?.canonicalVerseId).toBeNull()
    expect(unknownBook?.text).toBe('Unknown book')
    expect(unknownBook?.canonicalVerseId).toBeNull()

    const exceptions = db.select().from(verseMapExceptions).all()
    expect(exceptions).toHaveLength(2)
    expect(exceptions.map((row) => row.reason).sort()).toEqual([
      'no_such_canonical_verse',
      'unknown_book_number'
    ])

    const exceptionCount = db.select({ count: count() }).from(verseMapExceptions).get()?.count
    expect(exceptionCount).toBe(2)
  })

  it('resumes interrupted backfill without duplicating exceptions', () => {
    backfillTranslation('KJV', 1)
    backfillTranslation('KJV', 1)

    backfillTranslationUntilComplete('KJV', 1)
    const resumed = snapshotBackfillState()
    const uninterrupted = runUninterruptedFixtureBackfill()

    expect(resumed).toEqual(uninterrupted)
    expect(resumed.exceptions).toHaveLength(2)
  })

  it('leaves scripture read paths unchanged after backfill', async () => {
    const beforeRange = await getVersesByRange('KJV', 43, 3, 16, 16)
    const beforeSearch = await searchVerses('KJV', 'loved')
    backfillTranslationUntilComplete('KJV', 2)
    const afterRange = await getVersesByRange('KJV', 43, 3, 16, 16)
    const afterSearch = await searchVerses('KJV', 'loved')

    expect(afterRange).toEqual(beforeRange)
    expect(afterSearch).toEqual(beforeSearch)
  })

  it('recovers from stale progress when new verse rows appear', () => {
    backfillTranslationUntilComplete('KJV', 10)

    const db = getDb()
    db.insert(settings)
      .values({
        key: 'canonical_backfill:KJV',
        value: JSON.stringify({
          lastRowid: 999999,
          status: 'complete',
          mapped: 2,
          exceptions: 2,
          processed: 4
        })
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: {
          value: JSON.stringify({
            lastRowid: 999999,
            status: 'complete',
            mapped: 2,
            exceptions: 2,
            processed: 4
          })
        }
      })
      .run()

    db.insert(bibleVerses)
      .values({
        id: 'KJV-1-1-2',
        translationId: 'KJV',
        bookNumber: 1,
        bookName: 'Genesis',
        bookAbbreviation: 'Gen',
        chapter: 1,
        verse: 2,
        text: 'And the earth was without form'
      })
      .run()

    backfillTranslationUntilComplete('KJV', 1)

    const genesisVerseTwo = db
      .select()
      .from(bibleVerses)
      .where(eq(bibleVerses.id, 'KJV-1-1-2'))
      .get()
    expect(genesisVerseTwo?.canonicalVerseId).toBe('GEN.1.2')
  })

  it('does not run canonical backfill from initDatabase', () => {
    const dbSource = fs.readFileSync(path.join(__dirname, '../../../src/db/db.ts'), 'utf-8')
    expect(dbSource).not.toMatch(/migrateCanonicalVerses|backfillTranslation/)
  })
})
