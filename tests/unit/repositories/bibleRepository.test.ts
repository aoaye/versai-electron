import { eq } from 'drizzle-orm'
import { installBibleTranslationAsync } from '../../../src/db/repositories/bibleRepository'
import { bibleVerses } from '../../../src/db/schema'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('installBibleTranslationAsync', () => {
  beforeEach(() => {
    createTestDatabase()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('stores book abbreviations from book_aliases when installing verses', async () => {
    await installBibleTranslationAsync(
      'TST',
      'Test Bible',
      'English',
      'en',
      [
        {
          bookNumber: 43,
          bookName: 'John',
          chapter: 3,
          verse: 16,
          text: 'For God so loved the world'
        }
      ],
      () => {}
    )

    const verse = getDb()
      .select({ bookAbbreviation: bibleVerses.bookAbbreviation })
      .from(bibleVerses)
      .where(eq(bibleVerses.id, 'TST-43-3-16'))
      .get()

    expect(verse?.bookAbbreviation).toBe('JHN')
  })
})
