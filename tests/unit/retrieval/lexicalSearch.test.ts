import { eq } from 'drizzle-orm'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { getSqlite } from '../../../src/db/db'
import {
  bibleTranslations,
  bibleVerses,
  canonicalTexts,
  retrievalChunks
} from '../../../src/db/schema'
import {
  ensureScriptureFtsReady,
  rebuildChunkFtsForPivot,
  rebuildScriptureFts,
  rebuildVerseFtsForTranslation
} from '../../../src/db/scriptureFts'
import { rederiveVerseText } from '../../../src/db/migrateVerseText'
import { resetChunkGeneration } from '../../../src/db/migrateChunks'
import { uninstallBible } from '../../../src/db/repositories/bibleRepository'
import { FtsLexicalSearchEngine } from '../../../src/main/retrieval/lexicalSearchEngine'
import { buildFtsMatchQuery } from '../../../src/db/songFtsHelpers'
import { toSearchText, normalizeVerseText } from '../../../src/shared/textNormalization'
import { PROTESTANT_FULL_VERSE_COUNT } from '../../../src/shared/retrieval/types'

function seedTranslation(
  id: string,
  verses: Array<{
    verseId: string
    bookNumber: number
    chapter: number
    verse: number
    text: string
    canonicalVerseId: string
  }>
): void {
  const db = getDb()
  const now = new Date()
  db.insert(bibleTranslations)
    .values({
      id,
      name: id,
      language: 'English',
      languageTag: 'en',
      createdAt: now,
      updatedAt: now
    })
    .run()

  for (const verse of verses) {
    const normalized = normalizeVerseText(verse.text)
    db.insert(bibleVerses)
      .values({
        id: `${id}-${verse.bookNumber}-${verse.chapter}-${verse.verse}`,
        translationId: id,
        bookNumber: verse.bookNumber,
        chapter: verse.chapter,
        verse: verse.verse,
        text: verse.text,
        normalizedText: normalized,
        searchText: toSearchText(normalized),
        canonicalVerseId: verse.canonicalVerseId
      })
      .run()
  }
}

describe('VRS-129 lexical FTS retrieval', () => {
  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('resolves equal BM25 before limiting regardless of insertion order', () => {
    createTestDatabase({ seedCanonical: true })
    const engine = new FtsLexicalSearchEngine()
    for (const id of ['KJV', 'WEB']) {
      const verses = id === 'KJV' ? [3, 1, 2] : [2, 3, 1]
      seedTranslation(
        id,
        verses.map((verse) => ({
          verseId: 'MAT.6.' + verse,
          bookNumber: 40,
          chapter: 6,
          verse,
          text: 'identical wording',
          canonicalVerseId: 'MAT.6.' + verse
        }))
      )
      rebuildVerseFtsForTranslation(id)
      const hits = engine.search('identical wording', [id], 2)
      expect(hits.map((hit) => hit.canonicalVerseId)).toEqual(['MAT.6.1', 'MAT.6.2'])
      expect(hits[0]?.rank).toEqual(hits[1]?.rank)
    }
  })

  it('searches uppercase boolean words as literal verse wording', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('KJV', [
      {
        verseId: 'MAT.6.1',
        bookNumber: 40,
        chapter: 6,
        verse: 1,
        text: 'Know not fear or grief and trust.',
        canonicalVerseId: 'MAT.6.1'
      }
    ])
    rebuildVerseFtsForTranslation('KJV')
    const engine = new FtsLexicalSearchEngine()
    for (const query of ['NOT FEAR', 'OR GRIEF', 'AND TRUS']) {
      expect(engine.search(query, ['KJV'], 5).map((hit) => hit.canonicalVerseId)).toEqual([
        'MAT.6.1'
      ])
    }
  })

  it('reuses buildFtsMatchQuery prefix-AND semantics', () => {
    expect(buildFtsMatchQuery('steadfast love')).toBe('"steadfast"* AND "love"*')
    expect(buildFtsMatchQuery('"quoted phrase"')).toBe('"quoted"* AND "phrase"*')
  })

  it('finds verses by stemmed keyword and returns canonicalVerseId plus translationId', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      },
      {
        verseId: 'JHN.11.35',
        bookNumber: 43,
        chapter: 11,
        verse: 35,
        text: 'Jesus wept.',
        canonicalVerseId: 'JHN.11.35'
      }
    ])
    rebuildVerseFtsForTranslation('WEB')

    const engine = new FtsLexicalSearchEngine()
    const hits = engine.search('loving', ['WEB'], 10)
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0]?.canonicalVerseId).toBe('JHN.3.16')
    expect(hits[0]?.translationId).toBe('WEB')
    expect(hits[0]?.source).toBe('verse')
  })

  it('filters by translationIds', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      }
    ])
    seedTranslation('KJV', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      }
    ])
    rebuildVerseFtsForTranslation('WEB')
    rebuildVerseFtsForTranslation('KJV')

    const engine = new FtsLexicalSearchEngine()
    const webOnly = engine.search('loved', ['WEB'], 10)
    expect(webOnly.every((hit) => hit.translationId === 'WEB')).toBe(true)
    expect(engine.search('loved', [], 10)).toEqual([])
  })

  it('gives each translation its own LIMIT so peers are not starved (VRS-133)', () => {
    createTestDatabase({ seedCanonical: true })
    // WEB has many strong "loved" hits; KJV has one. A shared LIMIT of 1 would
    // previously return only WEB and drop KJV agreement evidence.
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      },
      {
        verseId: 'JHN.3.17',
        bookNumber: 43,
        chapter: 3,
        verse: 17,
        text: 'God loved us first',
        canonicalVerseId: 'JHN.3.17'
      }
    ])
    seedTranslation('KJV', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      }
    ])
    rebuildVerseFtsForTranslation('WEB')
    rebuildVerseFtsForTranslation('KJV')

    const engine = new FtsLexicalSearchEngine()
    const hits = engine.search('loved', ['WEB', 'KJV'], 1)
    const translations = new Set(hits.map((h) => h.translationId))
    expect(translations.has('WEB')).toBe(true)
    expect(translations.has('KJV')).toBe(true)
    expect(hits.filter((h) => h.translationId === 'WEB')).toHaveLength(1)
    expect(hits.filter((h) => h.translationId === 'KJV')).toHaveLength(1)
  })

  it('indexes chunk search_text with pivot as translationId', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.11.35',
        bookNumber: 43,
        chapter: 11,
        verse: 35,
        text: 'Jesus wept.',
        canonicalVerseId: 'JHN.11.35'
      }
    ])
    const db = getDb()
    const now = new Date()
    const searchText = toSearchText(normalizeVerseText('Jesus wept.'))
    db.insert(canonicalTexts)
      .values({
        id: 'hash-wept',
        normalizedText: normalizeVerseText('Jesus wept.'),
        searchText,
        contentHash: 'hash-wept'
      })
      .run()
    db.insert(retrievalChunks)
      .values({
        id: 'chunk-wept',
        canonicalTextId: 'hash-wept',
        chunkType: 'FULL_VERSE',
        pivotId: 'WEB',
        startVerseId: 'JHN.11.35',
        endVerseId: 'JHN.11.35',
        startSegmentIndex: -1,
        endSegmentIndex: -1,
        createdAt: now
      })
      .run()
    rebuildChunkFtsForPivot('WEB')

    const engine = new FtsLexicalSearchEngine()
    const hits = engine.search('wept', ['WEB'], 10)
    const chunkHit = hits.find((hit) => hit.source === 'chunk')
    expect(chunkHit?.canonicalVerseId).toBe('JHN.11.35')
    expect(chunkHit?.translationId).toBe('WEB')
    expect(chunkHit?.chunkId).toBe('chunk-wept')
  })

  it('rebuild after re-derivation restores FTS parity', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      }
    ])
    rebuildVerseFtsForTranslation('WEB')
    const sqlite = getSqlite()
    sqlite.prepare(`DELETE FROM scripture_fts WHERE translation_id = 'WEB'`).run()
    expect(
      (
        sqlite
          .prepare(`SELECT COUNT(*) AS c FROM scripture_fts WHERE translation_id = 'WEB'`)
          .get() as { c: number }
      ).c
    ).toBe(0)

    rederiveVerseText('WEB', 50)
    const count = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS c FROM scripture_fts WHERE translation_id = 'WEB' AND source = 'verse'`
        )
        .get() as { c: number }
    ).c
    expect(count).toBe(1)
    expect(new FtsLexicalSearchEngine().search('loved', ['WEB'], 5)[0]?.canonicalVerseId).toBe(
      'JHN.3.16'
    )
  })

  it('rebuilds FTS after force re-derive when verse count is a multiple of batch size', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'alpha one',
        canonicalVerseId: 'JHN.3.16'
      },
      {
        verseId: 'JHN.11.35',
        bookNumber: 43,
        chapter: 11,
        verse: 35,
        text: 'alpha two',
        canonicalVerseId: 'JHN.11.35'
      }
    ])
    rebuildVerseFtsForTranslation('WEB')
    getDb()
      .update(bibleVerses)
      .set({ text: 'omega revealed' })
      .where(eq(bibleVerses.id, 'WEB-43-3-16'))
      .run()

    rederiveVerseText('WEB', 2)

    const engine = new FtsLexicalSearchEngine()
    expect(engine.search('omega', ['WEB'], 5)[0]?.canonicalVerseId).toBe('JHN.3.16')
    expect(
      engine.search('alpha', ['WEB'], 5).some((hit) => hit.canonicalVerseId === 'JHN.3.16')
    ).toBe(false)
  })

  it('FTS query plan uses the virtual table and beats LIKE on a 31k fixture', () => {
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

    const canonicalIds = getSqlite()
      .prepare('SELECT id FROM canonical_verses ORDER BY ordinal LIMIT ?')
      .all(PROTESTANT_FULL_VERSE_COUNT) as Array<{ id: string }>
    expect(canonicalIds).toHaveLength(PROTESTANT_FULL_VERSE_COUNT)

    const needleOrdinal = 12345
    const needleCanonicalId = canonicalIds[needleOrdinal - 1]?.id
    expect(needleCanonicalId).toBeDefined()

    const insert = getSqlite().prepare(
      `INSERT INTO bible_verses (
         id, translation_id, book_number, chapter, verse, text,
         normalized_text, search_text, canonical_verse_id
       ) VALUES (?, 'WEB', 1, 1, ?, ?, ?, ?, ?)`
    )
    const tx = getSqlite().transaction(() => {
      for (let i = 1; i <= PROTESTANT_FULL_VERSE_COUNT; i += 1) {
        const text =
          i === needleOrdinal
            ? 'His steadfast love endures forever.'
            : `Unique filler verse number ${i}`
        const normalized = normalizeVerseText(text)
        insert.run(
          `WEB-1-1-${i}`,
          i,
          text,
          normalized,
          toSearchText(normalized),
          canonicalIds[i - 1].id
        )
      }
    })
    tx()

    rebuildVerseFtsForTranslation('WEB')
    ensureScriptureFtsReady()

    const sqlite = getSqlite()
    const plan = sqlite
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT canonical_verse_id FROM scripture_fts
         WHERE scripture_fts MATCH 'steadfast*' AND translation_id = 'WEB'`
      )
      .all() as Array<{ detail: string }>
    const planText = plan.map((row) => row.detail).join(' ')
    expect(planText.toLowerCase()).toMatch(/scripture_fts|virtual table|match/)

    const engine = new FtsLexicalSearchEngine()
    const ftsStarted = process.hrtime.bigint()
    const ftsHits = engine.search('steadfast', ['WEB'], 5)
    const ftsMs = Number(process.hrtime.bigint() - ftsStarted) / 1e6

    const likeStarted = process.hrtime.bigint()
    sqlite.prepare(`SELECT id FROM bible_verses WHERE text LIKE '%steadfast%'`).all()
    const likeMs = Number(process.hrtime.bigint() - likeStarted) / 1e6

    expect(ftsHits[0]?.canonicalVerseId).toBe(needleCanonicalId)
    expect(ftsMs).toBeLessThan(likeMs)
  })

  it('rebuildScriptureFts is idempotent with ensureScriptureFtsReady', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      }
    ])
    const first = rebuildScriptureFts()
    ensureScriptureFtsReady()
    const secondCount = (
      getSqlite().prepare('SELECT COUNT(*) AS c FROM scripture_fts').get() as { c: number }
    ).c
    expect(secondCount).toBe(first.indexed)
  })

  it('clears FTS when a translation is uninstalled', async () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.3.16',
        bookNumber: 43,
        chapter: 3,
        verse: 16,
        text: 'For God so loved the world',
        canonicalVerseId: 'JHN.3.16'
      }
    ])
    rebuildVerseFtsForTranslation('WEB')
    await uninstallBible('WEB')
    const count = (
      getSqlite()
        .prepare(`SELECT COUNT(*) AS c FROM scripture_fts WHERE translation_id = 'WEB'`)
        .get() as { c: number }
    ).c
    expect(count).toBe(0)
  })

  it('clears chunk FTS on chunk generation reset without dropping verse rows', () => {
    createTestDatabase({ seedCanonical: true })
    seedTranslation('WEB', [
      {
        verseId: 'JHN.11.35',
        bookNumber: 43,
        chapter: 11,
        verse: 35,
        text: 'Jesus wept.',
        canonicalVerseId: 'JHN.11.35'
      }
    ])
    const db = getDb()
    const now = new Date()
    const searchText = toSearchText(normalizeVerseText('Jesus wept.'))
    db.insert(canonicalTexts)
      .values({
        id: 'hash-reset',
        normalizedText: normalizeVerseText('Jesus wept.'),
        searchText,
        contentHash: 'hash-reset'
      })
      .run()
    db.insert(retrievalChunks)
      .values({
        id: 'chunk-reset',
        canonicalTextId: 'hash-reset',
        chunkType: 'FULL_VERSE',
        pivotId: 'WEB',
        startVerseId: 'JHN.11.35',
        endVerseId: 'JHN.11.35',
        startSegmentIndex: -1,
        endSegmentIndex: -1,
        createdAt: now
      })
      .run()
    rebuildVerseFtsForTranslation('WEB')
    rebuildChunkFtsForPivot('WEB')
    resetChunkGeneration('WEB')

    const sqlite = getSqlite()
    expect(
      (
        sqlite
          .prepare(
            `SELECT COUNT(*) AS c FROM scripture_fts WHERE translation_id = 'WEB' AND source = 'chunk'`
          )
          .get() as { c: number }
      ).c
    ).toBe(0)
    expect(
      (
        sqlite
          .prepare(
            `SELECT COUNT(*) AS c FROM scripture_fts WHERE translation_id = 'WEB' AND source = 'verse'`
          )
          .get() as { c: number }
      ).c
    ).toBe(1)
  })
})
