import { favoriteScriptures, bibleVerses } from '../../../src/db/schema'
import {
  getVersesByBook,
  getVersesByRange,
  getFavoriteScriptures,
  addFavoriteScripture
} from '../../../src/db/repositories/scriptureRepository'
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

describe('favorite scriptures segments_json', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: false, preexistingBible: false })
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('backfills legacy range rows into one-segment selections', async () => {
    getDb()
      .insert(favoriteScriptures)
      .values({
        id: 'fav-1',
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verseStart: 16,
        verseEnd: 17,
        segmentsJson: null,
        createdAt: new Date()
      })
      .run()

    const favorites = await getFavoriteScriptures()
    expect(favorites[0]?.segments).toEqual([
      { bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 17 }
    ])
  })

  it('writes segments_json when adding a favorite', async () => {
    const favorite = await addFavoriteScripture([
      { bookNumber: 19, bookName: 'Psalm', chapter: 23, start: 1, end: 6 }
    ])
    expect(favorite.segments).toEqual([
      { bookNumber: 19, bookName: 'Psalm', chapter: 23, start: 1, end: 6 }
    ])
    const row = getDb().select().from(favoriteScriptures).where().all()[0]
    expect(JSON.parse(row.segmentsJson ?? '[]')).toEqual(favorite.segments)
  })
})
