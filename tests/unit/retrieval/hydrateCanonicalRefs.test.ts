import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { bibleTranslations, bibleVerses } from '../../../src/db/schema'
import { hydrateCanonicalRefs } from '../../../src/db/repositories/scriptureRepository'
import { toSearchText, normalizeVerseText } from '../../../src/shared/textNormalization'

describe('hydrateCanonicalRefs', () => {
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('maps a canonical span to display verses for a translation', async () => {
    createTestDatabase({ seedCanonical: true })
    const db = getDb()
    const now = new Date()
    db.insert(bibleTranslations)
      .values({
        id: 'WEB',
        name: 'WEB',
        language: 'English',
        createdAt: now,
        updatedAt: now
      })
      .run()
    const text = 'For God so loved the world'
    const normalized = normalizeVerseText(text)
    db.insert(bibleVerses)
      .values({
        id: 'WEB-43-3-16',
        translationId: 'WEB',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text,
        normalizedText: normalized,
        searchText: toSearchText(normalized),
        canonicalVerseId: 'JHN.3.16'
      })
      .run()

    const rows = await hydrateCanonicalRefs('WEB', [
      {
        canonicalVerseId: 'JHN.3.16',
        spanEndVerseId: 'JHN.3.16',
        score: 1,
        sources: ['semantic']
      }
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]?.bookNumber).toBe(43)
    expect(rows[0]?.text).toContain('loved the world')
  })

  it('hydrates same-book spans that cross a chapter boundary', async () => {
    createTestDatabase({ seedCanonical: true })
    const db = getDb()
    const now = new Date()
    db.insert(bibleTranslations)
      .values({
        id: 'WEB',
        name: 'WEB',
        language: 'English',
        createdAt: now,
        updatedAt: now
      })
      .run()
    for (const row of [
      { id: 'WEB-45-8-39', chapter: 8, verse: 39, text: 'nor height nor depth' },
      { id: 'WEB-45-9-1', chapter: 9, verse: 1, text: 'I speak the truth in Christ' }
    ]) {
      const normalized = normalizeVerseText(row.text)
      db.insert(bibleVerses)
        .values({
          id: row.id,
          translationId: 'WEB',
          bookNumber: 45,
          chapter: row.chapter,
          verse: row.verse,
          text: row.text,
          normalizedText: normalized,
          searchText: toSearchText(normalized),
          canonicalVerseId: `ROM.${row.chapter}.${row.verse}`
        })
        .run()
    }

    const rows = await hydrateCanonicalRefs('WEB', [
      {
        canonicalVerseId: 'ROM.7.1',
        spanEndVerseId: 'ROM.9.1',
        score: 1,
        sources: ['lexical']
      },
      {
        canonicalVerseId: 'ROM.8.39',
        spanEndVerseId: 'ROM.9.1',
        score: 1,
        sources: ['lexical']
      }
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]?.canonicalVerseId).toBe('ROM.8.39')
    expect(rows[0]?.endChapter).toBe(9)
    expect(rows[0]?.text).toContain('height')
    expect(rows[0]?.text).toContain('truth')
  })
})
