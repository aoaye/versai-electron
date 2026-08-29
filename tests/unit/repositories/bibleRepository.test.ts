import { installBibleTranslationAsync } from '../../../src/db/repositories/bibleRepository'
import { bibleVerses, verseMapExceptions } from '../../../src/db/schema'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'

describe('installBibleTranslationAsync', () => {
  beforeEach(() => {
    createTestDatabase()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('maps canonical verse ids when installing verses', async () => {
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

    const verse = getDb().select().from(bibleVerses).get()

    expect(verse?.canonicalVerseId).toBe('JHN.3.16')
    expect(getDb().select().from(verseMapExceptions).all()).toHaveLength(0)
  })

  it('records an exception when an installed verse cannot map directly', async () => {
    await installBibleTranslationAsync(
      'TST',
      'Test Bible',
      'English',
      'en',
      [
        {
          bookNumber: 99,
          bookName: 'Unknown',
          chapter: 1,
          verse: 1,
          text: 'Unmapped verse'
        }
      ],
      () => {}
    )

    expect(getDb().select().from(bibleVerses).get()?.canonicalVerseId).toBeNull()
    expect(getDb().select().from(verseMapExceptions).get()).toMatchObject({
      translationId: 'TST',
      bibleVerseId: 'TST-99-1-1',
      reason: 'unknown_book_number'
    })
  })
})
