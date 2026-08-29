import { asc } from 'drizzle-orm'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import path from 'path'
import { bibleVerses, canonBooks, canonicalVerses } from '../../../src/db/schema'
import {
  getBooksForTranslation,
  getChaptersCount,
  getVersesByRange
} from '../../../src/db/repositories/scriptureRepository'
import {
  getCanonicalScriptureManifest,
  seedCanonicalScripture
} from '../../../src/db/seedCanonicalScripture'
import {
  getBooks,
  getCanonicalVerse,
  getCanonicalVersesInRange,
  resolveOrdinal,
  getCanonicalScriptureCounts,
  CANONICAL_VERSE_RANGE_MAX_SPAN
} from '../../../src/db/repositories/canonRepository'
import {
  createTestDatabase,
  closeActiveTestDatabase,
  insertSampleKjvVerse
} from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

const migrationsFolder = path.join(__dirname, '../../../src/db/migrations')

describe('canonical scripture seed and canonRepository', () => {
  beforeAll(() => {
    createTestDatabase()
  })

  afterAll(() => {
    closeActiveTestDatabase()
  })

  const manifest = getCanonicalScriptureManifest()

  it('seeded row counts match the dataset manifest', () => {
    const counts = getCanonicalScriptureCounts()
    expect(counts.canons).toBe(manifest.counts.canons)
    expect(counts.books).toBe(manifest.counts.books)
    expect(counts.canonBooks).toBe(manifest.counts.canonBooks)
    expect(counts.canonicalVerses).toBe(manifest.counts.canonicalVerses)
  })

  it('reference spine ordinals are globally unique and dense', () => {
    const db = getDb()
    const verses = db
      .select({ ordinal: canonicalVerses.ordinal })
      .from(canonicalVerses)
      .orderBy(asc(canonicalVerses.ordinal))
      .all()
    expect(verses).toHaveLength(manifest.counts.canonicalVerses)
    const ordinals = new Set<number>()
    verses.forEach((verse, index) => {
      expect(verse.ordinal).toBe(index + 1)
      ordinals.add(verse.ordinal)
    })
    expect(ordinals.size).toBe(manifest.counts.canonicalVerses)
  })

  it('canons order and omit books differently without changing verse ids or ordinals', () => {
    const protestant = getBooks('PROTESTANT')
    const catholic = getBooks('CATHOLIC')
    const orthodox = getBooks('EASTERN_ORTHODOX')

    expect(protestant.map((book) => book.id)).not.toContain('TOB')
    expect(catholic.map((book) => book.id)).toContain('TOB')
    expect(orthodox.map((book) => book.id)).toContain('TOB')
    expect(catholic.length).toBeGreaterThan(protestant.length)

    const tobInCatholic = catholic.find((book) => book.id === 'TOB')
    expect(tobInCatholic?.position).toBeGreaterThan(66)

    const johnVerse = getCanonicalVerse('JHN.3.16')
    expect(johnVerse?.ordinal).toBe(resolveOrdinal('JHN', 3, 16))
  })

  it('a book shared by two canons has one books row and two canon_books rows', () => {
    const db = getDb()
    const tobCanonRows = db.select().from(canonBooks).where(eq(canonBooks.bookId, 'TOB')).all()
    expect(tobCanonRows).toHaveLength(2)
    expect(tobCanonRows.map((row) => row.canonId).sort()).toEqual(['CATHOLIC', 'EASTERN_ORTHODOX'])
  })

  it('applying migration twice leaves row counts unchanged', () => {
    const db = getDb()
    const before = getCanonicalScriptureCounts()
    migrate(db, { migrationsFolder })
    seedCanonicalScripture(db)
    expect(getCanonicalScriptureCounts()).toEqual(before)
  })

  it('re-seeding leaves row counts unchanged', () => {
    const before = getCanonicalScriptureCounts()
    seedCanonicalScripture(getDb())
    expect(getCanonicalScriptureCounts()).toEqual(before)
  })

  it('getCanonicalVerse resolves JHN.3.16', () => {
    const verse = getCanonicalVerse('JHN.3.16')
    expect(verse).toMatchObject({ bookId: 'JHN', chapter: 3, verse: 16 })
    expect(verse?.ordinal).toBeGreaterThan(0)
  })

  it('getCanonicalVersesInRange returns inclusive span and rejects oversized spans', () => {
    const start = resolveOrdinal('JHN', 3, 16)
    const end = resolveOrdinal('JHN', 3, 17)
    expect(start).not.toBeNull()
    expect(end).not.toBeNull()
    const range = getCanonicalVersesInRange(start!, end!)
    expect(range).toHaveLength(2)
    expect(range[0].id).toBe('JHN.3.16')
    expect(range[1].id).toBe('JHN.3.17')

    expect(() => getCanonicalVersesInRange(1, CANONICAL_VERSE_RANGE_MAX_SPAN + 2)).toThrow(
      /exceeds/
    )
    expect(getCanonicalVersesInRange(10, 5)).toEqual([])
  })
})

describe('canonical scripture migration with pre-existing translations', () => {
  afterEach(() => {
    closeActiveTestDatabase()
  })

  const manifest = getCanonicalScriptureManifest()

  it('preserves scripture read paths when canonical seed is reapplied with an installed translation', async () => {
    createTestDatabase({ seedCanonical: true, preexistingBible: true })

    const beforeBooks = await getBooksForTranslation('KJV')
    const beforeChapters = await getChaptersCount('KJV', 43)
    const beforeVerses = await getVersesByRange('KJV', 43, 3, 16, 16)

    seedCanonicalScripture(getDb())

    expect(await getBooksForTranslation('KJV')).toEqual(beforeBooks)
    expect(await getChaptersCount('KJV', 43)).toBe(beforeChapters)
    expect(await getVersesByRange('KJV', 43, 3, 16, 16)).toEqual(beforeVerses)
    expect(getCanonicalScriptureCounts().canonicalVerses).toBe(manifest.counts.canonicalVerses)
  })

  it('does not mutate existing bible rows when seeding after translation install', () => {
    const db = createTestDatabase({ seedCanonical: false, preexistingBible: false })
    seedCanonicalScripture(db)
    insertSampleKjvVerse(db)
    seedCanonicalScripture(db)

    const verse = db.select().from(bibleVerses).where(eq(bibleVerses.id, 'KJV-43-3-16')).get()
    expect(verse?.text).toBe('For God so loved the world')
  })
})
