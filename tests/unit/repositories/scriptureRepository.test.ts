import { bibleVerses } from '../../../src/db/schema'
import { getVersesByBook, getVersesByRange } from '../../../src/db/repositories/scriptureRepository'
import { closeActiveTestDatabase, createTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('getVersesByBook', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false, preexistingBible: true })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('returns every verse in the book ordered by chapter then verse', async () => {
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
          text: 'For God sent not his Son'
        },
        {
          id: 'KJV-43-4-1',
          translationId: 'KJV',
          bookNumber: 43,
          bookName: 'John',
          bookAbbreviation: 'Jhn',
          chapter: 4,
          verse: 1,
          text: 'When therefore the Lord knew'
        }
      ])
      .run()

    const book = await getVersesByBook('KJV', 43)
    expect(book.map((verse) => `${verse.chapter}:${verse.verse}`)).toEqual(['3:16', '3:17', '4:1'])

    const chapter = await getVersesByRange('KJV', 43, 3, null, null)
    expect(chapter.map((verse) => verse.verse)).toEqual([16, 17])
  })
})
