import { getDb, getSqlite } from '../../../src/db/db'
import {
  bibleVersesHasLegacyBookColumns,
  finalizeCanonicalBibleVersesCleanup,
  runCanonicalCleanupPreflight
} from '../../../src/db/finalizeCanonicalMigration'
import { bibleVerses } from '../../../src/db/schema'
import { toCanonical } from '../../../src/db/repositories/alignmentRepository'
import { closeActiveTestDatabase, createTestDatabase } from './testDatabase'

function insertTranslation(id = 'TST'): void {
  const now = Date.now()
  getSqlite()
    .prepare(
      `INSERT INTO bible_translations
       (id, name, language, language_tag, created_at, updated_at)
       VALUES (?, ?, 'English', 'en', ?, ?)`
    )
    .run(id, `Translation ${id}`, now, now)
}

function insertLegacyVerse(options: {
  id: string
  translationId?: string
  bookNumber: number
  chapter: number
  verse: number
  canonicalVerseId?: string | null
}): void {
  getSqlite()
    .prepare(
      `INSERT INTO bible_verses
       (id, translation_id, book_number, book_name, book_abbreviation,
        chapter, verse, text, canonical_verse_id)
       VALUES (?, ?, ?, 'Legacy', 'Leg', ?, ?, 'Text', ?)`
    )
    .run(
      options.id,
      options.translationId ?? 'TST',
      options.bookNumber,
      options.chapter,
      options.verse,
      options.canonicalVerseId ?? null
    )
}

describe('finalizeCanonicalBibleVersesCleanup', () => {
  beforeEach(() => {
    createTestDatabase({ finalizeCanonical: false })
    insertTranslation()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('leaves columns intact for an unresolved exception', () => {
    insertLegacyVerse({ id: 'TST-99-1-1', bookNumber: 99, chapter: 1, verse: 1 })
    getSqlite()
      .prepare(
        `INSERT INTO verse_map_exceptions
         (id, translation_id, bible_verse_id, book_number, chapter, verse, reason, created_at)
         VALUES ('exception-1', 'TST', 'TST-99-1-1', 99, 1, 1, 'unknown_book_number', ?)`
      )
      .run(Date.now())

    const preflight = runCanonicalCleanupPreflight()
    const result = finalizeCanonicalBibleVersesCleanup()

    expect(preflight.ok).toBe(false)
    expect(preflight.blockers.some((blocker) => blocker.kind === 'unresolved_exception')).toBe(true)
    expect(result.applied).toBe(false)
    expect(bibleVersesHasLegacyBookColumns()).toBe(true)
  })

  it('removes legacy columns and preserves rows after successful preflight', () => {
    insertLegacyVerse({
      id: 'TST-43-3-16',
      bookNumber: 43,
      chapter: 3,
      verse: 16,
      canonicalVerseId: 'JHN.3.16'
    })

    const result = finalizeCanonicalBibleVersesCleanup()

    expect(result).toEqual({ applied: true })
    expect(bibleVersesHasLegacyBookColumns()).toBe(false)
    expect(getSqlite().prepare('SELECT COUNT(*) AS count FROM bible_verses').get()).toEqual({
      count: 1
    })
  })

  it('preserves merge rows with nullable direct ids through alignment resolution', () => {
    insertLegacyVerse({ id: 'TST-43-3-16', bookNumber: 43, chapter: 3, verse: 16 })
    getSqlite()
      .prepare(
        `INSERT INTO verse_alignments
         (id, translation_id, kind, local_book_number, local_chapter,
          local_verse_start, local_verse_end, canonical_verse_id_start,
          canonical_verse_id_end, provenance, created_at)
         VALUES ('merge-1', 'TST', 'MERGED', 43, 3, 16, 16,
                 'JHN.3.16', 'JHN.3.17', 'test', ?)`
      )
      .run(Date.now())
    getSqlite()
      .prepare(
        `INSERT INTO verse_map_exceptions
         (id, translation_id, bible_verse_id, book_number, chapter, verse, reason, created_at)
         VALUES ('exception-merge', 'TST', 'TST-43-3-16', 43, 3, 16,
                 'no_such_canonical_verse', ?)`
      )
      .run(Date.now())

    expect(finalizeCanonicalBibleVersesCleanup()).toEqual({ applied: true })
    expect(toCanonical('TST', { bookNumber: 43, chapter: 3, verse: 16 })).toMatchObject({
      kind: 'MERGED'
    })
    expect(getDb().select().from(bibleVerses).get()?.canonicalVerseId).toBeNull()
  })

  it('preserves split rows with nullable direct ids through alignment resolution', () => {
    insertLegacyVerse({ id: 'TST-43-3-16a', bookNumber: 43, chapter: 3, verse: 16 })
    insertLegacyVerse({ id: 'TST-43-3-17a', bookNumber: 43, chapter: 3, verse: 17 })
    getSqlite()
      .prepare(
        `INSERT INTO verse_alignments
         (id, translation_id, kind, local_book_number, local_chapter,
          local_verse_start, local_verse_end, canonical_verse_id_start,
          canonical_verse_id_end, provenance, created_at)
         VALUES ('split-1', 'TST', 'SPLIT', 43, 3, 16, 17,
                 'JHN.3.16', 'JHN.3.16', 'test', ?)`
      )
      .run(Date.now())
    const insertException = getSqlite().prepare(
      `INSERT INTO verse_map_exceptions
       (id, translation_id, bible_verse_id, book_number, chapter, verse, reason, created_at)
       VALUES (?, 'TST', ?, 43, 3, ?, 'no_such_canonical_verse', ?)`
    )
    insertException.run('exception-split-1', 'TST-43-3-16a', 16, Date.now())
    insertException.run('exception-split-2', 'TST-43-3-17a', 17, Date.now())

    expect(finalizeCanonicalBibleVersesCleanup()).toEqual({ applied: true })
    expect(toCanonical('TST', { bookNumber: 43, chapter: 3, verse: 17 })).toMatchObject({
      kind: 'SPLIT',
      canonicalVerseId: 'JHN.3.16'
    })
    expect(getDb().select().from(bibleVerses).all()).toHaveLength(2)
  })

  it('is a no-op when cleanup was already applied', () => {
    expect(finalizeCanonicalBibleVersesCleanup()).toEqual({ applied: true })
    expect(finalizeCanonicalBibleVersesCleanup()).toEqual({ applied: false })
  })

  it('blocks interrupted-style pending rows', () => {
    insertLegacyVerse({ id: 'TST-43-3-16', bookNumber: 43, chapter: 3, verse: 16 })

    const preflight = runCanonicalCleanupPreflight()

    expect(preflight.ok).toBe(false)
    expect(preflight.blockers).toContainEqual({
      kind: 'pending_backfill',
      translationId: 'TST',
      bibleVerseId: 'TST-43-3-16',
      bookNumber: 43,
      chapter: 3,
      verse: 16
    })
    expect(bibleVersesHasLegacyBookColumns()).toBe(true)
  })
})
