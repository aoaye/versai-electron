import { eq, sql } from 'drizzle-orm'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import {
  bibleTranslations,
  bibleVerses,
  canonicalTexts,
  retrievalChunks
} from '../../../src/db/schema'
import {
  generateChunksForPivot,
  generateChunksUntilComplete,
  getChunkGenerationStatus,
  resetChunkGeneration
} from '../../../src/db/migrateChunks'
import { generateChunks } from '../../../src/main/retrieval/chunkGenerator'
import { buildFullVerseChunks } from '../../../src/main/retrieval/fullVerseSource'
import { runBenchmark } from '../../../src/main/retrieval/benchmark/harness'
import { HashEmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'
import { normalizeVerseText } from '../../../src/shared/textNormalization'
import { DEFAULT_CHUNK_PROFILE } from '../../../src/shared/retrieval/types'
import type { VerseRecord } from '../../../src/shared/retrieval/types'

const EPH_3 =
  'Blessed be the God and Father of our Lord Jesus Christ, who has blessed us in Christ with every spiritual blessing in the heavenly places,'
const EPH_4 =
  'even as he chose us in him before the foundation of the world, that we should be holy and blameless before him in love.'

const JOHN_316 =
  'For God so loved the world, that he gave his one and only Son, that whoever believes in him should not perish, but have eternal life.'

function verse(id: string, text: string, extras?: Partial<VerseRecord>): VerseRecord {
  return {
    canonicalVerseId: id,
    rawText: text,
    pivotId: 'WEB',
    languageTag: 'en',
    ...extras
  }
}

describe('chunk generators', () => {
  it('defaults to FULL_VERSE only', () => {
    const chunks = generateChunks([
      verse('JHN.3.16', JOHN_316),
      verse('JHN.3.17', 'For God did not send his Son into the world to judge the world.')
    ])
    expect(chunks.every((chunk) => chunk.chunkType === 'FULL_VERSE')).toBe(true)
    expect(DEFAULT_CHUNK_PROFILE).toEqual(['FULL_VERSE'])
    expect(chunks).toHaveLength(2)
  })

  it('selects each generator independently', () => {
    const verses = [
      verse('JHN.3.16', JOHN_316),
      verse('JHN.3.17', 'For God did not send his Son into the world to judge the world.')
    ]
    expect(
      generateChunks(verses, { types: ['SENTENCE'] }).every((c) => c.chunkType === 'SENTENCE')
    ).toBe(true)
    expect(
      generateChunks(verses, { types: ['PHRASE'] }).every((c) => c.chunkType === 'PHRASE')
    ).toBe(true)
    expect(
      generateChunks(verses, { types: ['PHRASE_SPAN'] }).every((c) => c.chunkType === 'PHRASE_SPAN')
    ).toBe(true)
    expect(
      generateChunks(verses, { types: ['VERSE_SPAN'] }).every((c) => c.chunkType === 'VERSE_SPAN')
    ).toBe(true)
  })

  it('buildFullVerseChunks delegates to the shared generator', () => {
    const verses = [verse('JHN.11.35', 'Jesus wept.')]
    expect(buildFullVerseChunks(verses)).toEqual(generateChunks(verses, { types: ['FULL_VERSE'] }))
  })

  it('maps identical sentence text across verses to one content hash', () => {
    const refrain = 'His steadfast love endures forever.'
    const chunks = generateChunks([verse('PSA.136.1', refrain), verse('PSA.136.2', refrain)], {
      types: ['SENTENCE']
    })
    expect(chunks).toHaveLength(2)
    expect(new Set(chunks.map((chunk) => chunk.contentHash)).size).toBe(1)
    expect(chunks.map((chunk) => chunk.startVerseId).sort()).toEqual(['PSA.136.1', 'PSA.136.2'])
  })

  it('produces one SENTENCE chunk spanning Ephesians 1:3-14 fixture verses', () => {
    const chunks = generateChunks([verse('EPH.1.3', EPH_3), verse('EPH.1.4', EPH_4)], {
      types: ['SENTENCE']
    })
    expect(chunks).toHaveLength(1)
    expect(chunks[0]?.startVerseId).toBe('EPH.1.3')
    expect(chunks[0]?.endVerseId).toBe('EPH.1.4')
    expect(chunks[0]?.canonicalVerseIds).toEqual(['EPH.1.3', 'EPH.1.4'])
  })

  it('records adjacent phrase-span provenance inside a verse', () => {
    const phrases = generateChunks([verse('JHN.3.16', JOHN_316)], { types: ['PHRASE'] })
    const spans = generateChunks([verse('JHN.3.16', JOHN_316)], { types: ['PHRASE_SPAN'] })
    expect(phrases.length).toBeGreaterThan(1)
    expect(spans.length).toBe(phrases.length - 1)
    expect(spans[0]?.startSegmentIndex).toBe(0)
    expect(spans[0]?.endSegmentIndex).toBe(1)
    expect(spans[0]?.startVerseId).toBe('JHN.3.16')
    expect(spans[0]?.endVerseId).toBe('JHN.3.16')
  })

  it('records adjacent verse-span provenance', () => {
    const spans = generateChunks(
      [
        verse('JHN.3.16', JOHN_316),
        verse('JHN.3.17', 'For God did not send his Son into the world to judge the world.')
      ],
      { types: ['VERSE_SPAN'] }
    )
    expect(spans).toHaveLength(1)
    expect(spans[0]?.startVerseId).toBe('JHN.3.16')
    expect(spans[0]?.endVerseId).toBe('JHN.3.17')
    expect(spans[0]?.canonicalVerseIds).toEqual(['JHN.3.16', 'JHN.3.17'])
  })
})

describe('chunk persist', () => {
  beforeEach(() => {
    createTestDatabase({ seedCanonical: true, preexistingBible: false })
    const db = getDb()
    const now = new Date()
    db.insert(bibleTranslations)
      .values({
        id: 'WEB',
        name: 'World English Bible',
        language: 'English',
        languageTag: 'en',
        createdAt: now,
        updatedAt: now
      })
      .run()

    const rows: Array<{
      id: string
      bookNumber: number
      book: string
      abbr: string
      chapter: number
      verse: number
      text: string
      canonical: string
    }> = [
      {
        id: 'WEB-49-1-3',
        bookNumber: 49,
        book: 'Ephesians',
        abbr: 'Eph',
        chapter: 1,
        verse: 3,
        text: EPH_3,
        canonical: 'EPH.1.3'
      },
      {
        id: 'WEB-49-1-4',
        bookNumber: 49,
        book: 'Ephesians',
        abbr: 'Eph',
        chapter: 1,
        verse: 4,
        text: EPH_4,
        canonical: 'EPH.1.4'
      },
      {
        id: 'WEB-19-136-1',
        bookNumber: 19,
        book: 'Psalms',
        abbr: 'Psa',
        chapter: 136,
        verse: 1,
        text: 'His steadfast love endures forever.',
        canonical: 'PSA.136.1'
      },
      {
        id: 'WEB-19-136-2',
        bookNumber: 19,
        book: 'Psalms',
        abbr: 'Psa',
        chapter: 136,
        verse: 2,
        text: 'His steadfast love endures forever.',
        canonical: 'PSA.136.2'
      }
    ]

    db.insert(bibleVerses)
      .values(
        rows.map((row) => ({
          id: row.id,
          translationId: 'WEB',
          bookNumber: row.bookNumber,
          bookName: row.book,
          bookAbbreviation: row.abbr,
          chapter: row.chapter,
          verse: row.verse,
          text: row.text,
          normalizedText: normalizeVerseText(row.text),
          searchText: normalizeVerseText(row.text),
          canonicalVerseId: row.canonical
        }))
      )
      .run()
  })

  afterEach(() => {
    closeActiveTestDatabase()
  })

  it('persists identical sentence text as one canonical_texts row', () => {
    generateChunksUntilComplete('WEB', ['SENTENCE'])
    const db = getDb()
    const refrainHash = db
      .select({ count: sql<number>`count(*)` })
      .from(canonicalTexts)
      .where(
        eq(canonicalTexts.normalizedText, normalizeVerseText('His steadfast love endures forever.'))
      )
      .get()
    expect(Number(refrainHash?.count)).toBe(1)

    const occurrences = db
      .select()
      .from(retrievalChunks)
      .where(eq(retrievalChunks.chunkType, 'SENTENCE'))
      .all()
    const psalm = occurrences.filter(
      (row) => row.startVerseId === 'PSA.136.1' || row.startVerseId === 'PSA.136.2'
    )
    expect(psalm).toHaveLength(2)
    expect(new Set(psalm.map((row) => row.canonicalTextId)).size).toBe(1)
  })

  it('does not persist opt-in types on the default profile', () => {
    generateChunksUntilComplete('WEB')
    const db = getDb()
    const types = db.select({ chunkType: retrievalChunks.chunkType }).from(retrievalChunks).all()
    expect(new Set(types.map((row) => row.chunkType))).toEqual(new Set(['FULL_VERSE']))
  })

  it('resumes book-at-a-time and reports status over the persist API', () => {
    resetChunkGeneration('WEB')
    const first = generateChunksForPivot('WEB', ['FULL_VERSE'], 1)
    expect(first.complete).toBe(false)
    const mid = getChunkGenerationStatus('WEB')
    expect(mid.status).toBe('in_progress')
    expect(mid.processedBooks).toBe(1)
    generateChunksUntilComplete('WEB', ['FULL_VERSE'])
    const done = getChunkGenerationStatus('WEB')
    expect(done.status).toBe('complete')
    expect(done.pendingBooks).toBe(0)
  })

  it('stays pending when WEB is absent', () => {
    resetChunkGeneration('WEB')
    const db = getDb()
    db.delete(bibleVerses).run()
    db.delete(bibleTranslations).where(eq(bibleTranslations.id, 'WEB')).run()
    const result = generateChunksForPivot('WEB', ['FULL_VERSE'], 1)
    expect(result.complete).toBe(true)
    expect(getChunkGenerationStatus('WEB').status).toBe('pending')
  })

  it('does not sticky-complete when verses lack canonical ids', () => {
    resetChunkGeneration('WEB')
    const db = getDb()
    db.update(bibleVerses).set({ canonicalVerseId: null }).run()
    const result = generateChunksForPivot('WEB', ['FULL_VERSE'], 1)
    expect(result.complete).toBe(true)
    expect(getChunkGenerationStatus('WEB').status).toBe('pending')
    expect(getChunkGenerationStatus('WEB').chunkCount).toBe(0)
  })

  it('stays pending when some books are mapped and others are unmapped-only', () => {
    resetChunkGeneration('WEB')
    const db = getDb()
    db.update(bibleVerses)
      .set({ canonicalVerseId: null })
      .where(eq(bibleVerses.bookNumber, 49))
      .run()
    generateChunksUntilComplete('WEB', ['FULL_VERSE'])
    expect(getChunkGenerationStatus('WEB').status).toBe('pending')
    expect(getChunkGenerationStatus('WEB').chunkCount).toBeGreaterThan(0)
  })

  it('rescans earlier books after backfill maps previously unmapped verses', () => {
    resetChunkGeneration('WEB')
    const db = getDb()
    db.update(bibleVerses)
      .set({ canonicalVerseId: null })
      .where(eq(bibleVerses.bookNumber, 19))
      .run()
    generateChunksUntilComplete('WEB', ['FULL_VERSE'])
    expect(getChunkGenerationStatus('WEB').status).toBe('pending')

    db.update(bibleVerses)
      .set({ canonicalVerseId: 'PSA.136.1' })
      .where(eq(bibleVerses.id, 'WEB-19-136-1'))
      .run()
    db.update(bibleVerses)
      .set({ canonicalVerseId: 'PSA.136.2' })
      .where(eq(bibleVerses.id, 'WEB-19-136-2'))
      .run()
    // Simulate scheduleChunkGeneration after backfill: pending restart resets the cursor.
    generateChunksUntilComplete('WEB', ['FULL_VERSE'])
    const psalmChunks = db
      .select()
      .from(retrievalChunks)
      .where(eq(retrievalChunks.chunkType, 'FULL_VERSE'))
      .all()
      .filter((row) => row.startVerseId.startsWith('PSA.'))
    expect(psalmChunks.length).toBeGreaterThan(0)
    expect(getChunkGenerationStatus('WEB').status).toBe('complete')
  })
})

describe('chunk generator edge cases', () => {
  it('skips empty verse text', () => {
    const chunks = generateChunks([verse('JHN.3.16', '   ')], { types: ['FULL_VERSE'] })
    expect(chunks).toHaveLength(0)
  })
})

describe('harness chunk-type hook', () => {
  it('indexes SENTENCE chunks when chunkTypes is set', async () => {
    const engine = new HashEmbeddingEngine({ dimension: 32 })
    const report = await runBenchmark({
      config: {
        id: 'sentence-hook',
        pivotIds: ['WEB'],
        modelId: engine.id,
        dimension: 32,
        quantization: 'float32',
        documentPrefix: 'none',
        queryPrefix: 'none'
      },
      verses: [verse('JHN.3.16', JOHN_316), verse('GEN.1.1', 'In the beginning, God created.')],
      queries: [
        {
          id: 'eq-001',
          query: 'For God so loved the world',
          expected: ['JHN.3.16'],
          class: 'exact_quotation',
          language: 'en',
          surface: 'typed'
        }
      ],
      engine,
      chunkTypes: ['SENTENCE']
    })
    expect(report.cost.chunkCount).toBeGreaterThan(0)
    expect(report.queries[0]?.recallAt1).toBe(1)
  })

  it('indexes multi-verse SENTENCE chunks so any span member is recallable', async () => {
    const engine = new HashEmbeddingEngine({ dimension: 32 })
    const joined = `${EPH_3} ${EPH_4}`
    const report = await runBenchmark({
      config: {
        id: 'sentence-span-hook',
        pivotIds: ['WEB'],
        modelId: engine.id,
        dimension: 32,
        quantization: 'float32',
        documentPrefix: 'none',
        queryPrefix: 'none'
      },
      verses: [verse('EPH.1.3', EPH_3), verse('EPH.1.4', EPH_4)],
      queries: [
        {
          id: 'eq-end',
          query: joined,
          expected: ['EPH.1.4'],
          class: 'exact_quotation',
          language: 'en',
          surface: 'typed'
        }
      ],
      engine,
      chunkTypes: ['SENTENCE']
    })
    expect(report.cost.chunkCount).toBe(1)
    expect(
      report.queries[0]?.topHits.some((hit) =>
        (hit.canonicalVerseIds ?? [hit.canonicalVerseId]).includes('EPH.1.4')
      )
    ).toBe(true)
    expect(report.queries[0]?.recallAt1).toBe(1)
  })
})
