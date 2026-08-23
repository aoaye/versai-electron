import { bibleTranslations, bibleVerses, verseAlignments } from '../../../src/db/schema'
import { resetAlignmentBookCaches } from '../../../src/db/repositories/alignmentRepository'
import {
  alignSecondaryForPrimaryVerses,
  alignOnePrimaryVerseForTest
} from '../../../src/db/repositories/scriptureAlignmentRepository'
import { seedVerseAlignments } from '../../../src/db/seedVerseAlignments'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import type { ScriptureVerseInfo } from '../../../src/shared/types'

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

function primaryVerse(
  overrides: Partial<ScriptureVerseInfo> & { verse: number; translationId: string }
): ScriptureVerseInfo {
  return {
    id: `${overrides.translationId}-43-3-${overrides.verse}`,
    bookNumber: 43,
    bookName: 'John',
    bookAbbreviation: 'Jhn',
    chapter: 3,
    text: `primary ${overrides.verse}`,
    ...overrides
  }
}

describe('scriptureAlignmentRepository', () => {
  beforeEach(() => {
    createTestDatabase()
    resetAlignmentBookCaches()
    seedVerseAlignments(getDb())
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('marks omitted canonical verses without secondary blocks', () => {
    insertTranslation('KJV')
    insertTranslation('NA28')
    insertVerse('KJV', 'KJV-41-16-9', 41, 16, 9, 'primary nine', 'MRK.16.9')

    const aligned = alignSecondaryForPrimaryVerses(
      [primaryVerse({ translationId: 'KJV', verse: 9, bookNumber: 41, chapter: 16 })],
      'NA28',
      'NA28'
    )
    expect(aligned[0].status).toBe('omitted')
    expect(aligned[0].block).toBeUndefined()
  })

  it('returns merged secondary block with span citation once per merge group', () => {
    const now = new Date()
    insertTranslation('KJV')
    insertTranslation('MERGED-FIX')
    insertVerse('KJV', 'KJV-45-16-25', 45, 16, 25, 'p25', 'ROM.16.25')
    insertVerse('KJV', 'KJV-45-16-26', 45, 16, 26, 'p26', 'ROM.16.26')
    insertVerse('KJV', 'KJV-45-16-27', 45, 16, 27, 'p27', 'ROM.16.27')
    insertVerse('MERGED-FIX', 'MERGED-45-16-25', 45, 16, 25, 'merged secondary')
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

    const primaries = [25, 26, 27].map((verse) =>
      primaryVerse({
        translationId: 'KJV',
        verse,
        bookNumber: 45,
        chapter: 16,
        bookName: 'Romans'
      })
    )
    const aligned = alignSecondaryForPrimaryVerses(primaries, 'MERGED-FIX', 'MERGED-FIX')
    expect(aligned[0].status).toBe('merged')
    expect(aligned[0].block?.reference).toBe('Romans 16:25-27')
    expect(aligned[0].block?.text).toBe('merged secondary')
    expect(aligned[1].block).toBeUndefined()
    expect(aligned[2].block).toBeUndefined()
  })

  it('joins split secondary locals into one block', () => {
    const now = new Date()
    insertTranslation('KJV')
    insertTranslation('SPLIT-FIX')
    insertVerse('KJV', 'KJV-43-3-16', 43, 3, 16, 'primary sixteen', 'JHN.3.16')
    insertVerse('SPLIT-FIX', 'SPLIT-43-3-16', 43, 3, 16, 'split a')
    insertVerse('SPLIT-FIX', 'SPLIT-43-3-17', 43, 3, 17, 'split b')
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

    const aligned = alignOnePrimaryVerseForTest(
      primaryVerse({ translationId: 'KJV', verse: 16 }),
      'SPLIT-FIX',
      'SPLIT-FIX'
    )
    expect(aligned.status).toBe('split')
    expect(aligned.block?.text).toBe('split a split b')
    expect(aligned.block?.reference).toBe('John 3:16-17')
  })

  it('aligns one-to-one verses via canonical ids', () => {
    insertTranslation('KJV')
    insertTranslation('ESV')
    insertVerse('KJV', 'KJV-43-3-16', 43, 3, 16, 'primary', 'JHN.3.16')
    insertVerse('ESV', 'ESV-43-3-16', 43, 3, 16, 'secondary', 'JHN.3.16')

    const aligned = alignSecondaryForPrimaryVerses(
      [primaryVerse({ translationId: 'KJV', verse: 16 })],
      'ESV',
      'ESV'
    )
    expect(aligned[0]).toEqual({
      status: 'aligned',
      block: {
        label: 'ESV',
        reference: 'Book 3:16',
        text: 'secondary'
      }
    })
  })
})
