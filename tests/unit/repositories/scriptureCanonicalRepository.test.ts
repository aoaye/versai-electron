import { eq } from 'drizzle-orm'
import { bibleVerses } from '../../../src/db/schema'
import {
  getVersesByCanonicalIds,
  getVersesForSelection
} from '../../../src/db/repositories/scriptureRepository'
import { toCanonicalSpans } from '../../../src/db/repositories/scriptureCanonicalRepository'
import {
  closeActiveTestDatabase,
  createTestDatabase,
  insertSampleKjvVerse
} from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('scriptureCanonicalRepository', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: true, preexistingBible: false })
    insertSampleKjvVerse(getDb())
    getDb()
      .insert(bibleVerses)
      .values([
        {
          id: 'KJV-43-3-17',
          translationId: 'KJV',
          bookNumber: 43,
          bookName: 'John',
          bookAbbreviation: 'Jhn',
          chapter: 3,
          verse: 17,
          text: 'For God sent not his Son',
          canonicalVerseId: 'JHN.3.17'
        },
        {
          id: 'KJV-11-11-2',
          translationId: 'KJV',
          bookNumber: 11,
          bookName: '1 Kings',
          bookAbbreviation: '1Ki',
          chapter: 11,
          verse: 2,
          text: 'v2',
          canonicalVerseId: '1KI.11.2'
        },
        {
          id: 'KJV-11-11-7',
          translationId: 'KJV',
          bookNumber: 11,
          bookName: '1 Kings',
          bookAbbreviation: '1Ki',
          chapter: 11,
          verse: 7,
          text: 'v7',
          canonicalVerseId: '1KI.11.7'
        }
      ])
      .run()
    getDb()
      .update(bibleVerses)
      .set({ canonicalVerseId: 'JHN.3.16' })
      .where(eq(bibleVerses.id, 'KJV-43-3-16'))
      .run()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('resolves a single verse to a canonical id', async () => {
    const refs = await toCanonicalSpans({
      translationId: 'KJV',
      segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
    })
    expect(refs).toEqual([{ canonicalVerseId: 'JHN.3.16' }])
  })

  it('preserves multi-segment order through getVersesForSelection', async () => {
    const verses = await getVersesForSelection('KJV', {
      translationId: 'KJV',
      segments: [
        { bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 2, end: 2 },
        { bookNumber: 11, bookName: '1 Kings', chapter: 11, start: 7, end: 7 }
      ]
    })
    expect(verses.map((verse) => verse.verse)).toEqual([2, 7])
  })

  it('getVersesByCanonicalIds preserves mixed scalar and span order', async () => {
    const verses = await getVersesByCanonicalIds('KJV', [
      { canonicalVerseId: 'JHN.3.17' },
      { startId: 'JHN.3.16', endId: 'JHN.3.16' }
    ])
    expect(verses.map((verse) => verse.verse)).toEqual([17, 16])
  })
})
