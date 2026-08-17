import { eq } from 'drizzle-orm'
import {
  bibleTranslations,
  bibleVerses,
  verseAlignments,
  verseMapExceptions
} from '../../../src/db/schema'
import {
  listUnresolvedVerseMapExceptions,
  reconcileVerseMapExceptions,
  resetAlignmentBookCaches,
  resolveInTranslation,
  toCanonical
} from '../../../src/db/repositories/alignmentRepository'
import {
  getVerseAlignmentSeedProvenance,
  seedVerseAlignments
} from '../../../src/db/seedVerseAlignments'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

function insertTranslation(id: string): void {
  const now = new Date()
  getDb()
    .insert(bibleTranslations)
    .values({
      id,
      name: id,
      language: 'English',
      languageTag: 'en',
      createdAt: now,
      updatedAt: now
    })
    .run()
}

function insertVerse(
  translationId: string,
  id: string,
  bookNumber: number,
  chapter: number,
  verse: number,
  text: string,
  canonicalVerseId: string | null = null
): void {
  getDb()
    .insert(bibleVerses)
    .values({
      id,
      translationId,
      bookNumber,
      bookName: 'Book',
      bookAbbreviation: 'Bk',
      chapter,
      verse,
      text,
      canonicalVerseId
    })
    .run()
}

describe('alignmentRepository', () => {
  beforeEach(() => {
    createTestDatabase()
    resetAlignmentBookCaches()
    seedVerseAlignments(getDb())
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('returns ONE_TO_ONE via bible_verses canonical_verse_id', () => {
    insertTranslation('KJV')
    insertVerse('KJV', 'KJV-43-3-16', 43, 3, 16, 'For God so loved the world', 'JHN.3.16')

    const resolved = resolveInTranslation('JHN.3.16', 'KJV')
    expect(resolved).toEqual({
      kind: 'ONE_TO_ONE',
      local: { bookNumber: 43, chapter: 3, verse: 16 },
      bibleVerseId: 'KJV-43-3-16'
    })

    const canonical = toCanonical('KJV', { bookNumber: 43, chapter: 3, verse: 16 })
    expect(canonical).toEqual({ kind: 'ONE_TO_ONE', canonicalVerseId: 'JHN.3.16' })
  })

  it('returns OMITTED for seeded critical-text pericope omissions', () => {
    insertTranslation('NA28')

    const resolved = resolveInTranslation('MRK.16.9', 'NA28')
    expect(resolved).toEqual({ kind: 'OMITTED' })
  })

  it('returns MERGED local verse for a canonical span', () => {
    const now = new Date()
    insertTranslation('MERGED-FIX')
    getDb()
      .insert(verseAlignments)
      .values({
        id: 'fixture-rom-16-25-27-merged',
        translationId: 'MERGED-FIX',
        kind: 'MERGED',
        localBookNumber: 45,
        localChapter: 16,
        localVerseStart: 25,
        localVerseEnd: 25,
        canonicalVerseIdStart: 'ROM.16.25',
        canonicalVerseIdEnd: 'ROM.16.27',
        provenance: 'fixture',
        createdAt: now
      })
      .run()

    const resolved = resolveInTranslation('ROM.16.26', 'MERGED-FIX')
    expect(resolved?.kind).toBe('MERGED')
    if (resolved?.kind === 'MERGED') {
      expect(resolved.local).toEqual({ bookNumber: 45, chapter: 16, verse: 25 })
      expect(resolved.canonicalSpan).toEqual({ startId: 'ROM.16.25', endId: 'ROM.16.27' })
    }

    const canonical = toCanonical('MERGED-FIX', { bookNumber: 45, chapter: 16, verse: 25 })
    expect(canonical).toEqual({
      kind: 'MERGED',
      canonicalSpan: { startId: 'ROM.16.25', endId: 'ROM.16.27' }
    })
  })

  it('resolves every psalm 23 verse through the OFFSET range rule', () => {
    insertTranslation('PSALM-OFFSET')

    for (let spineVerse = 1; spineVerse <= 6; spineVerse += 1) {
      const canonicalId = `PSA.23.${spineVerse}`
      const resolved = resolveInTranslation(canonicalId, 'PSALM-OFFSET')
      expect(resolved).toEqual({
        kind: 'OFFSET',
        local: { bookNumber: 19, chapter: 23, verse: spineVerse + 1 }
      })

      const inverse = toCanonical('PSALM-OFFSET', {
        bookNumber: 19,
        chapter: 23,
        verse: spineVerse + 1
      })
      expect(inverse).toEqual({ kind: 'OFFSET', canonicalVerseId: canonicalId })
    }
  })

  it('inverts SPLIT mappings between local verses and one canonical verse', () => {
    const now = new Date()
    insertTranslation('SPLIT-FIX')
    getDb()
      .insert(verseAlignments)
      .values({
        id: 'fixture-split',
        translationId: 'SPLIT-FIX',
        kind: 'SPLIT',
        localBookNumber: 43,
        localChapter: 3,
        localVerseStart: 16,
        localVerseEnd: 17,
        canonicalVerseIdStart: 'JHN.3.16',
        canonicalVerseIdEnd: 'JHN.3.16',
        provenance: 'fixture',
        createdAt: now
      })
      .run()

    const resolved = resolveInTranslation('JHN.3.16', 'SPLIT-FIX')
    expect(resolved?.kind).toBe('SPLIT')

    const canonical = toCanonical('SPLIT-FIX', { bookNumber: 43, chapter: 3, verse: 16 })
    expect(canonical).toEqual({
      kind: 'SPLIT',
      canonicalVerseId: 'JHN.3.16',
      localSpan: { bookNumber: 43, chapter: 3, verseStart: 16, verseEnd: 17 }
    })
  })

  it('lists unresolved verse_map_exceptions after reconciliation', () => {
    insertTranslation('UNRESOLVED')
    insertVerse('UNRESOLVED', 'UNRESOLVED-99-1-1', 99, 1, 1, 'Unknown', null)

    const now = new Date()
    getDb()
      .insert(verseMapExceptions)
      .values({
        id: 'exc-unknown-book',
        translationId: 'UNRESOLVED',
        bibleVerseId: 'UNRESOLVED-99-1-1',
        bookNumber: 99,
        chapter: 1,
        verse: 1,
        reason: 'unknown_book_number',
        createdAt: now
      })
      .run()

    reconcileVerseMapExceptions()
    const unresolved = listUnresolvedVerseMapExceptions()
    expect(unresolved.some((row) => row.id === 'exc-unknown-book')).toBe(true)
  })

  it('records seed provenance for known omissions and psalm offset', () => {
    const provenance = getVerseAlignmentSeedProvenance()
    expect(provenance).toMatch(/NA28|critical text/i)

    const db = getDb()
    const markOmission = db
      .select()
      .from(verseAlignments)
      .where(eq(verseAlignments.id, 'omit-mrk-16-9-20'))
      .get()
    const psalmOffset = db
      .select()
      .from(verseAlignments)
      .where(eq(verseAlignments.id, 'offset-psa-superscription'))
      .get()

    expect(markOmission?.provenance).toMatch(/NA28|critical/i)
    expect(psalmOffset?.kind).toBe('OFFSET')
  })
})
