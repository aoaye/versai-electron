import { installBibleTranslationAsync } from '../../../src/db/repositories/bibleRepository'
import { bibleTranslations, bibleVerses, verseMapExceptions } from '../../../src/db/schema'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb, getSqlite } from '../../../src/db/db'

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

  it('keeps the previous translation and search rows when the swap fails after staging', async () => {
    const verse = { bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'Original' }
    await installBibleTranslationAsync('TST', 'Original Bible', 'English', 'en', [verse], () => {})
    const sqlite = getSqlite()
    sqlite.exec(`INSERT INTO scripture_fts(row_id,source,translation_id,search_text)
      VALUES ('verse:TST-43-3-16','verse','TST','original');
      CREATE TRIGGER reject_test BEFORE INSERT ON bible_verses
        BEGIN SELECT RAISE(ABORT,'Write failed'); END;`)
    const progress = jest.fn()
    await expect(
      installBibleTranslationAsync(
        'TST',
        'New Bible',
        'English',
        'en',
        [{ ...verse, text: 'Replacement' }],
        progress
      )
    ).rejects.toMatchObject({ message: 'Write failed' })
    expect(progress).not.toHaveBeenCalledWith(100)
    expect(getDb().select().from(bibleTranslations).get()?.name).toBe('Original Bible')
    expect(getDb().select().from(bibleVerses).get()?.text).toBe('Original')
    expect(
      sqlite.prepare("SELECT search_text FROM scripture_fts WHERE translation_id='TST'").get()
    ).toEqual({ search_text: 'original' })
    expect(
      sqlite.prepare("SELECT name FROM sqlite_temp_master WHERE name LIKE 'bible_import_%'").all()
    ).toEqual([])
    sqlite.exec('DROP TRIGGER reject_test')
    await installBibleTranslationAsync(
      'TST',
      'New Bible',
      'English',
      'en',
      [{ ...verse, text: 'Replacement' }],
      progress
    )
    expect(progress).toHaveBeenLastCalledWith(100)
    expect(getDb().select().from(bibleVerses).get()?.text).toBe('Replacement')
  })
  it('keeps staged verses invisible and rejects a conflicting install', async () => {
    const verse = { bookNumber: 43, bookName: 'John', chapter: 3, verse: 16, text: 'Original' }
    const install = (): Promise<void> =>
      installBibleTranslationAsync('TST', 'Original Bible', 'English', 'en', [verse], () => {})
    const pending = install()
    expect(getDb().select().from(bibleTranslations).all()).toHaveLength(0)
    await expect(install()).rejects.toThrow('already being installed')
    await pending
    await expect(
      installBibleTranslationAsync('TST', 'Empty', 'English', 'en', [], () => {})
    ).rejects.toThrow()
    expect(getDb().select().from(bibleVerses).get()?.text).toBe('Original')
  })
})
