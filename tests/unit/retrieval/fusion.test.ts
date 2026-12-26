import { getCanonicalVerse } from '../../../src/db/repositories/canonRepository'
import {
  parseEmbeddedScriptureReferences,
  parseScriptureReferenceQuery
} from '../../../src/main/referenceParserService'
import {
  buildFusionDebug,
  expandAdjacentCandidates,
  fuseSourceHits,
  reciprocalRankScore,
  sourceHitsFromCanonicalIds
} from '../../../src/shared/retrieval/fusion'
import {
  V1_LIVE_RETRIEVAL_PROFILE,
  V1_MANUAL_RETRIEVAL_PROFILE
} from '../../../src/shared/retrieval/retrievalProfile'
import type { VectorIndexHit } from '../../../src/main/retrieval/vectorIndex'
import {
  competitionRanks,
  calibratedSemanticHits,
  createRetrievalEngine,
  mapSemanticHitsToVerses
} from '../../../src/main/retrieval/retrievalEngine'
import { generateChunks } from '../../../src/main/retrieval/chunkGenerator'
import { HashEmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'
import { exactCosineTopK } from '../../../src/shared/retrieval/exactSearch'
import { quantizeInt8, l2Normalize } from '../../../src/shared/retrieval/quantize'
import type { VerseRecord } from '../../../src/shared/retrieval/types'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getDb } from '../../../src/db/db'
import { rebuildVerseFtsForTranslation } from '../../../src/db/scriptureFts'
import {
  bibleTranslations,
  bibleVerses,
  canonicalTexts,
  retrievalChunks
} from '../../../src/db/schema'
import { toSearchText, normalizeVerseText } from '../../../src/shared/textNormalization'
import { FtsLexicalSearchEngine } from '../../../src/main/retrieval/lexicalSearchEngine'

const ROM_38 = 'ROM.8.38'
const ROM_39 = 'ROM.8.39'
const JHN_16 = 'JHN.3.16'

describe('fusion', () => {
  it('applies the BGE score floor exclusively to the calibrated matrix and encoder', () => {
    const score = (value: number): VectorIndexHit => ({
      canonicalTextId: 'JHN.3.16',
      rowOffset: 0,
      score: value * 127 * 127
    })
    const hits = [score(0.75), score(0.5)]
    const digest = 'caa81676ddd94f6d473f76725d4f0230f33a2649f4d2ce35156984fc2516073e'
    expect(calibratedSemanticHits(hits, 'balanced-bge-small-en', digest)).toEqual(hits.slice(0, 1))
    const borderline = [score(0.7), score(0.677)]
    expect(calibratedSemanticHits(borderline, 'balanced-bge-small-en', digest, true)).toEqual(
      borderline.slice(0, 1)
    )
    expect(calibratedSemanticHits(borderline, 'balanced-bge-small-en', digest, false)).toEqual(
      borderline
    )
    expect(calibratedSemanticHits(borderline, 'fast-minilm-l6-v2', digest, true)).toEqual(
      borderline
    )
    expect(calibratedSemanticHits(hits, 'fast-minilm-l6-v2', digest)).toEqual(hits)
    expect(calibratedSemanticHits(hits, 'accurate-embeddinggemma-300m', digest)).toEqual(hits)
    expect(calibratedSemanticHits(hits, 'balanced-bge-small-en', 'other')).toEqual(hits)
    const arcticDigest = 'f7559d90bb404e12701156e48ec55d04d66ff5fdb6d5d337e70cd3dd4c180b55'
    expect(calibratedSemanticHits(hits, 'balanced-arctic-embed-s', arcticDigest)).toEqual(
      hits.slice(0, 1)
    )
    expect(
      calibratedSemanticHits(borderline, 'balanced-arctic-embed-s', arcticDigest, true)
    ).toEqual(borderline.slice(0, 1))
    expect(calibratedSemanticHits(hits, 'balanced-arctic-embed-s', 'other')).toEqual(hits)
  })
  it('ranks a typed reference hit above lexical and semantic for the same query', async () => {
    const engine = createRetrievalEngine({
      profileFor: () => V1_MANUAL_RETRIEVAL_PROFILE,
      parse: () => ({
        ok: true,
        value: { segments: [], canonicalIds: [JHN_16], bookId: 'JHN' }
      }),
      lexicalSearch: () => [
        { source: 'lexical', canonicalVerseId: 'GEN.1.1', rank: 1 },
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 5 }
      ],
      semanticSearch: async () => [
        { source: 'semantic', canonicalVerseId: 'PSA.23.1', rank: 1 },
        { source: 'semantic', canonicalVerseId: JHN_16, rank: 8 }
      ],
      getOrdinal: () => null
    })

    const result = await engine.search({ query: 'John 3:16' })
    expect(result.profileVersion).toBe(V1_MANUAL_RETRIEVAL_PROFILE.version)
    expect(result.candidates[0]?.canonicalVerseId).toBe(JHN_16)
    expect(result.candidates[0]?.sources).toEqual(
      expect.arrayContaining(['reference', 'lexical', 'semantic'])
    )
  })

  it('marks only inferred live chapter starts with the installed alias parser', async () => {
    createTestDatabase({ seedCanonical: true })
    try {
      const engine = createRetrievalEngine({
        profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
        parse: parseScriptureReferenceQuery,
        parseEmbedded: parseEmbeddedScriptureReferences,
        lexicalSearch: () => [],
        semanticSearch: async () => [],
        getOrdinal: (id) => getCanonicalVerse(id)?.ordinal ?? null
      })
      const repeated = await engine.search({
        surface: 'live',
        query: 'Psalm 23 then Romans 8 then Psalm 23'
      })
      expect(repeated.candidates.map((c) => c.canonicalVerseId)).toEqual(['ROM.8.1', 'PSA.23.1'])
      const across = await engine.search({ surface: 'live', query: 'John 2:25 then John 3' })
      expect(across.candidates.map((c) => [c.canonicalVerseId, c.spanEndVerseId])).toEqual([
        ['JHN.2.25', 'JHN.2.25'],
        ['JHN.3.1', 'JHN.3.1']
      ])
      expect(across.chapterFallbackIds).toEqual(['JHN.3.1'])
      const adjacent = await engine.search({ surface: 'live', query: 'John 3 then John 3 verse 2' })
      expect(adjacent.candidates.map((c) => [c.canonicalVerseId, c.spanEndVerseId])).toEqual([
        ['JHN.3.2', 'JHN.3.2']
      ])
      expect(adjacent.chapterFallbackIds).toBeUndefined()
      const mixed = await engine.search({ surface: 'live', query: 'John 99 then Psalm 23' })
      expect(mixed.chapterFallbackIds).toContain('PSA.23.1')
      expect(mixed.candidates.some((c) => c.canonicalVerseId === 'PSA.23.1')).toBe(true)
      for (const [query, id] of [
        ['Psalm 23', 'PSA.23.1'],
        ['John 3', 'JHN.3.1'],
        ['John three', 'JHN.3.1'],
        ['1 John 3', '1JN.3.1'],
        ['Turn to John chapter three', 'JHN.3.1']
      ]) {
        expect((await engine.search({ surface: 'live', query })).chapterFallbackIds).toEqual([id])
        expect(
          (await engine.search({ surface: 'manual', query })).chapterFallbackIds
        ).toBeUndefined()
      }
      for (const query of ['John 3:1', 'John chapter three verse one', 'Jude 1', 'John 3:1-3']) {
        const result = await engine.search({ surface: 'live', query })
        expect(result.candidates).not.toHaveLength(0)
        expect(result.chapterFallbackIds).toBeUndefined()
      }
    } finally {
      closeActiveTestDatabase()
    }
  })

  it('keeps multiple named references in speech distinct with the installed alias parser', async () => {
    createTestDatabase({ seedCanonical: true })
    try {
      const known = new Map([
        ['JHN.3.16', 10],
        ['ROM.8.28', 20]
      ])
      const engine = createRetrievalEngine({
        profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
        parse: parseScriptureReferenceQuery,
        parseEmbedded: parseEmbeddedScriptureReferences,
        lexicalSearch: jest.fn(),
        semanticSearch: jest.fn(),
        getOrdinal: (id) => known.get(id) ?? null
      })
      const res = await engine.search({
        surface: 'live',
        query:
          'First read John chapter three verse sixteen and then Romans chapter eight verse twenty eight'
      })
      expect(res.candidates.map((c) => [c.canonicalVerseId, c.spanEndVerseId])).toEqual([
        ['JHN.3.16', 'JHN.3.16'],
        ['ROM.8.28', 'ROM.8.28']
      ])
    } finally {
      closeActiveTestDatabase()
    }
  })

  it('resolves known exact references without neighboring hits or embeddings', async () => {
    const ids = ['JHN.3.16', 'JHN.3.17', 'JHN.3.19']
    const semanticSearch = jest.fn()
    const lexicalSearch = jest.fn()
    const engine = createRetrievalEngine({
      profileFor: () => V1_MANUAL_RETRIEVAL_PROFILE,
      parse: () => ({ ok: true, value: { segments: [], canonicalIds: ids, bookId: 'JHN' } }),
      lexicalSearch,
      semanticSearch,
      getOrdinal: (id) => (ids.includes(id) ? Number(id.split('.')[2]) : null)
    })
    const result = await engine.search({ query: 'John 3:16-17,19', includeFusionDebug: true })
    expect(result.candidates.map((c) => [c.canonicalVerseId, c.spanEndVerseId])).toEqual([
      ['JHN.3.16', 'JHN.3.17'],
      ['JHN.3.19', 'JHN.3.19']
    ])
    expect(result.partial.semanticOutcome).toBe('reference_resolved')
    expect(result.fusionDebug?.referenceHits).toHaveLength(3)
    expect(lexicalSearch).not.toHaveBeenCalled()
    expect(semanticSearch).not.toHaveBeenCalled()
  })

  it('collapses lexical and semantic hits for the same verse into one combined score', () => {
    const fused = fuseSourceHits(
      [
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 1, chunkId: 'c-lex' },
        { source: 'semantic', canonicalVerseId: JHN_16, rank: 1, chunkId: 'c-sem' }
      ],
      60
    )
    expect(fused).toHaveLength(1)
    expect(fused[0]?.score).toBeCloseTo(reciprocalRankScore(1, 60) * 2)
    expect(fused[0]?.sources.sort()).toEqual(['lexical', 'semantic'])
    expect(fused[0]?.sourceRanks).toEqual({ lexical: 1, semantic: 1 })
    expect(fused[0]?.chunkIds.sort()).toEqual(['c-lex', 'c-sem'])
  })

  it('merges lexical hits from two translations and applies agreement boost with cap', () => {
    const single = fuseSourceHits(
      [{ source: 'lexical', canonicalVerseId: JHN_16, rank: 1, translationId: 'WEB' }],
      60,
      { agreementCap: 3 }
    )
    const multi = fuseSourceHits(
      [
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 1, translationId: 'WEB' },
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 1, translationId: 'KJV' },
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 2, translationId: 'NIV' },
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 3, translationId: 'ESV' }
      ],
      60,
      { agreementCap: 3 }
    )
    expect(multi).toHaveLength(1)
    expect(multi[0]?.agreementCount).toBe(3)
    expect(multi[0]?.agreementTranslationIds?.sort()).toEqual(['KJV', 'NIV', 'WEB'])
    expect(multi[0]?.score ?? 0).toBeGreaterThan(single[0]?.score ?? 0)
    // Cap drops the 4th translation (ESV at rank 3 is kept among best three ranks — WEB/KJV/NIV).
    expect(multi[0]?.agreementTranslationIds).not.toContain('ESV')
  })

  it('merges adjacent verse hits into a span within the configured window', () => {
    const ordinals: Record<string, number> = { [ROM_38]: 100, [ROM_39]: 101, 'GEN.1.1': 1 }
    const fused = fuseSourceHits(
      [
        { source: 'lexical', canonicalVerseId: ROM_38, rank: 1 },
        { source: 'semantic', canonicalVerseId: ROM_39, rank: 2 },
        { source: 'lexical', canonicalVerseId: 'GEN.1.1', rank: 3 }
      ],
      60
    )
    const expanded = expandAdjacentCandidates(fused, (id) => ordinals[id] ?? null, 2, 8)
    const span = expanded.find((row) => row.canonicalVerseId === ROM_38)
    expect(span?.spanEndVerseId).toBe(ROM_39)
    expect(
      expanded.some((row) => row.canonicalVerseId === ROM_39 && row.spanEndVerseId === ROM_39)
    ).toBe(false)
  })

  it('does not merge adjacent ordinals across book boundaries', () => {
    const fused = fuseSourceHits(
      [
        { source: 'lexical', canonicalVerseId: 'MAL.4.6', rank: 1 },
        { source: 'lexical', canonicalVerseId: 'MAT.1.1', rank: 2 }
      ],
      60
    )
    const expanded = expandAdjacentCandidates(
      fused,
      (id) => ({ 'MAL.4.6': 50, 'MAT.1.1': 51 })[id] ?? null,
      2,
      8
    )
    expect(expanded).toHaveLength(2)
    expect(expanded.every((row) => row.spanEndVerseId === row.canonicalVerseId)).toBe(true)
  })

  it('counts duplicate semantic hits for the same verse once in RRF', () => {
    const fused = fuseSourceHits(
      [
        { source: 'semantic', canonicalVerseId: JHN_16, rank: 1, chunkId: 'c-full' },
        { source: 'semantic', canonicalVerseId: JHN_16, rank: 3, chunkId: 'c-sent' }
      ],
      60
    )
    expect(fused).toHaveLength(1)
    expect(fused[0]?.score).toBeCloseTo(reciprocalRankScore(1, 60))
    expect(fused[0]?.chunkIds.sort()).toEqual(['c-full', 'c-sent'])
  })

  it('returns partial results when semantic search times out', async () => {
    const engine = createRetrievalEngine({
      profileFor: () => ({ ...V1_MANUAL_RETRIEVAL_PROFILE, semanticTimeoutMs: 20 }),
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [{ source: 'lexical', canonicalVerseId: JHN_16, rank: 1 }],
      semanticSearch: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve([]), 200)
        }),
      getOrdinal: () => null
    })
    const result = await engine.search({ query: 'loved' })
    expect(result.partial.semantic).toBe(true)
    expect(result.partial.semanticOutcome).toBe('timed_out')
    expect(result.candidates[0]?.canonicalVerseId).toBe(JHN_16)
  })

  it('marks semantic partial when the vector index is unavailable', async () => {
    const engine = createRetrievalEngine({
      profileFor: () => V1_MANUAL_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [{ source: 'lexical', canonicalVerseId: JHN_16, rank: 1 }],
      semanticSearch: async () => null,
      getOrdinal: () => null
    })
    const result = await engine.search({ query: 'loved' })
    expect(result.partial.semantic).toBe(true)
    expect(result.partial.semanticOutcome).toBe('unavailable')
    expect(result.candidates[0]?.canonicalVerseId).toBe(JHN_16)
  })

  it('ranks a typed reference above a competing lexical hit with the same RRF score', async () => {
    const engine = createRetrievalEngine({
      profileFor: () => V1_MANUAL_RETRIEVAL_PROFILE,
      parse: () => ({
        ok: true,
        value: { segments: [], canonicalIds: [JHN_16], bookId: 'JHN' }
      }),
      lexicalSearch: () => [{ source: 'lexical', canonicalVerseId: 'JHN.1.1', rank: 1 }],
      semanticSearch: async () => [],
      getOrdinal: () => null
    })
    const result = await engine.search({ query: 'John 3:16' })
    expect(result.candidates[0]?.canonicalVerseId).toBe(JHN_16)
    expect(result.candidates[0]?.sources).toContain('reference')
  })

  it('uses live profile defaults for limit and timeout when surface is live', async () => {
    const engine = createRetrievalEngine({
      profileFor: (surface) =>
        surface === 'live' ? V1_LIVE_RETRIEVAL_PROFILE : V1_MANUAL_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () =>
        Array.from({ length: 20 }, (_, index) => ({
          source: 'lexical' as const,
          canonicalVerseId: `JHN.3.${index + 1}`,
          rank: index + 1
        })),
      semanticSearch: async () => [],
      getOrdinal: () => null
    })
    const result = await engine.search({ query: 'loved', surface: 'live' })
    expect(result.profileVersion).toBe(V1_LIVE_RETRIEVAL_PROFILE.version)
    expect(result.surface).toBe('live')
    expect(result.candidates).toHaveLength(V1_LIVE_RETRIEVAL_PROFILE.limit)
  })

  it('returns fusion debug without changing candidate order when includeFusionDebug is set', async () => {
    const engine = createRetrievalEngine({
      profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 1 },
        { source: 'lexical', canonicalVerseId: 'GEN.1.1', rank: 2 }
      ],
      semanticSearch: async () => [{ source: 'semantic', canonicalVerseId: JHN_16, rank: 3 }],
      getOrdinal: () => null
    })
    const plain = await engine.search({ query: 'loved', surface: 'live' })
    const debug = await engine.search({
      query: 'loved',
      surface: 'live',
      includeFusionDebug: true
    })
    expect(debug.fusionDebug).toBeDefined()
    expect(debug.fusionDebug?.fused[0]?.canonicalVerseId).toBe(JHN_16)
    expect(debug.fusionDebug?.fused[0]?.contributions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'lexical', rank: 1 }),
        expect.objectContaining({ source: 'semantic', rank: 3 })
      ])
    )
    expect(debug.candidates.map((row) => row.canonicalVerseId)).toEqual(
      plain.candidates.map((row) => row.canonicalVerseId)
    )
  })
})

describe('buildFusionDebug', () => {
  it('lists per-source RRF contributions for each fused verse', () => {
    const debug = buildFusionDebug(
      [
        { source: 'lexical', canonicalVerseId: JHN_16, rank: 1 },
        { source: 'semantic', canonicalVerseId: JHN_16, rank: 2 }
      ],
      60
    )
    expect(debug.lexicalHits).toHaveLength(1)
    expect(debug.semanticHits).toHaveLength(1)
    expect(debug.fused[0]?.fusedScore).toBeCloseTo(
      reciprocalRankScore(1, 60) + reciprocalRankScore(2, 60)
    )
    expect(debug.fused[0]?.contributions).toHaveLength(2)
  })
})

describe('chunk profile comparison (production generators)', () => {
  const verses: VerseRecord[] = [
    {
      canonicalVerseId: JHN_16,
      rawText: 'For God so loved the world, that he gave his only Son',
      pivotId: 'WEB',
      languageTag: 'en'
    },
    {
      canonicalVerseId: ROM_38,
      rawText: 'For I am sure that neither death nor life',
      pivotId: 'WEB',
      languageTag: 'en'
    },
    {
      canonicalVerseId: ROM_39,
      rawText: 'nor height nor depth, nor anything else in all creation',
      pivotId: 'WEB',
      languageTag: 'en'
    }
  ]

  it('records more PHRASE chunks than FULL_VERSE without changing default profile', () => {
    const full = generateChunks(verses, { types: ['FULL_VERSE'] })
    const phrase = generateChunks(verses, { types: ['PHRASE'] })
    expect(phrase.length).toBeGreaterThan(full.length)
    expect(V1_MANUAL_RETRIEVAL_PROFILE.chunkTypes).toEqual(['FULL_VERSE'])
  })

  it('VERSE_SPAN precompute adds rows; expansion recovers the multi-verse pair without those rows', () => {
    const spans = generateChunks(verses, { types: ['VERSE_SPAN'] })
    expect(spans.length).toBeGreaterThan(0)
    const fused = fuseSourceHits(
      [
        { source: 'lexical', canonicalVerseId: ROM_38, rank: 1 },
        { source: 'lexical', canonicalVerseId: ROM_39, rank: 2 }
      ],
      60
    )
    const expanded = expandAdjacentCandidates(
      fused,
      (id) => ({ [ROM_38]: 10, [ROM_39]: 11 })[id] ?? null,
      1,
      8
    )
    expect(expanded[0]?.canonicalVerseId).toBe(ROM_38)
    expect(expanded[0]?.spanEndVerseId).toBe(ROM_39)
  })

  it('hash-semantic FULL_VERSE ranks an exact quotation; FTS ranks the same gold', async () => {
    createTestDatabase({ seedCanonical: true })
    const dbNow = new Date()
    const db = getDb()
    db.insert(bibleTranslations)
      .values({
        id: 'WEB',
        name: 'WEB',
        language: 'English',
        createdAt: dbNow,
        updatedAt: dbNow
      })
      .run()
    const text = verses[0].rawText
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
        canonicalVerseId: JHN_16
      })
      .run()
    rebuildVerseFtsForTranslation('WEB')
    const fts = new FtsLexicalSearchEngine().search('loved the world', ['WEB'], 5)
    expect(fts[0]?.canonicalVerseId).toBe(JHN_16)
    const paraphrase = new FtsLexicalSearchEngine().search('God loved humanity', ['WEB'], 5)
    expect(paraphrase.some((hit) => hit.canonicalVerseId === JHN_16)).toBe(false)

    const engine = new HashEmbeddingEngine({ dimension: 8 })
    const chunks = generateChunks(verses.slice(0, 1), { types: ['FULL_VERSE'] })
    const vectors = await engine.embed(
      chunks.map((chunk) => chunk.text),
      'passage'
    )
    const dim = engine.nativeDimension
    const int8 = new Int8Array(chunks.length * dim)
    vectors.forEach((vector, index) => {
      int8.set(quantizeInt8(l2Normalize(vector)), index * dim)
    })
    const queryVec = (await engine.embed([text], 'query'))[0]
    const hits = exactCosineTopK(
      {
        dimension: dim,
        rows: chunks.map((chunk) => ({
          chunkId: chunk.id,
          canonicalVerseId: chunk.startVerseId
        })),
        int8
      },
      quantizeInt8(l2Normalize(queryVec)),
      3
    )
    expect(hits[0]?.canonicalVerseId).toBe(JHN_16)
    closeActiveTestDatabase()
  })

  it('maps semantic content-hash ids to verses through the chunks table', () => {
    createTestDatabase({ seedCanonical: true })
    const db = getDb()
    const now = new Date()
    const hashId = 'hash-jhn-316'
    db.insert(bibleTranslations)
      .values({
        id: 'WEB',
        name: 'WEB',
        language: 'English',
        createdAt: now,
        updatedAt: now
      })
      .run()
    db.insert(canonicalTexts)
      .values({
        id: hashId,
        normalizedText: 'for god so loved the world',
        searchText: 'for god so loved the world',
        contentHash: 'content-jhn-316'
      })
      .run()
    db.insert(retrievalChunks)
      .values({
        id: 'chunk-jhn-316',
        canonicalTextId: hashId,
        chunkType: 'FULL_VERSE',
        pivotId: 'WEB',
        startVerseId: JHN_16,
        endVerseId: JHN_16,
        startSegmentIndex: null,
        endSegmentIndex: null,
        createdAt: now
      })
      .run()

    const mapped = mapSemanticHitsToVerses([hashId])
    expect(mapped).toEqual([
      {
        canonicalTextId: hashId,
        canonicalVerseId: JHN_16,
        chunkId: 'chunk-jhn-316'
      }
    ])
    closeActiveTestDatabase()
  })
})

describe('sourceHitsFromCanonicalIds', () => {
  it('assigns 1-based ranks', () => {
    expect(sourceHitsFromCanonicalIds('reference', [JHN_16, ROM_38])).toEqual([
      { source: 'reference', canonicalVerseId: JHN_16, rank: 1 },
      { source: 'reference', canonicalVerseId: ROM_38, rank: 2 }
    ])
  })

  it('propagates semanticScore and semanticMargin through fuseSourceHits and expandAdjacentCandidates', () => {
    const fused = fuseSourceHits(
      [
        {
          source: 'semantic',
          canonicalVerseId: JHN_16,
          rank: 1,
          semanticScore: 0.78,
          semanticMargin: 0.09
        },
        {
          source: 'semantic',
          canonicalVerseId: ROM_38,
          rank: 2,
          semanticScore: 0.69,
          semanticMargin: 0
        }
      ],
      60
    )
    expect(fused[0]?.semanticScore).toBeCloseTo(0.78)
    expect(fused[0]?.semanticMargin).toBeCloseTo(0.09)

    const expanded = expandAdjacentCandidates(
      fused,
      (id) => ({ [JHN_16]: 10, [ROM_38]: 20 })[id] ?? null,
      2,
      8
    )
    expect(expanded[0]?.semanticScore).toBeCloseTo(0.78)
    expect(expanded[0]?.semanticMargin).toBeCloseTo(0.09)

    const fusedWithOverlap = fuseSourceHits(
      [
        { source: 'semantic', canonicalVerseId: 'JHN.3.15', rank: 1 },
        { source: 'semantic', canonicalVerseId: JHN_16, rank: 2 },
        { source: 'semantic', canonicalVerseId: 'JHN.3.17', rank: 3 }
      ],
      60
    ).map((c) =>
      c.canonicalVerseId === JHN_16
        ? { ...c, lexicalOverlap: 0.75, lexicalOverlapCount: 6 }
        : { ...c, lexicalOverlap: 0.1, lexicalOverlapCount: 1 }
    )
    const mergedSpan = expandAdjacentCandidates(
      fusedWithOverlap,
      (id) => ({ 'JHN.3.15': 100, [JHN_16]: 101, 'JHN.3.17': 102 })[id] ?? null,
      2,
      8
    )
    expect(mergedSpan).toHaveLength(1)
    expect(mergedSpan[0]?.canonicalVerseId).toBe('JHN.3.15')
    expect(mergedSpan[0]?.spanEndVerseId).toBe('JHN.3.17')
    expect(mergedSpan[0]?.lexicalOverlap).toBeCloseTo(0.75)
    expect(mergedSpan[0]?.lexicalOverlapCount).toBe(6)
  })
})

it('orders exact ties consistently in fusion, debug records and expanded spans', () => {
  const hits = [
    ...sourceHitsFromCanonicalIds('semantic', ['ROM.1.1']),
    ...sourceHitsFromCanonicalIds('lexical', ['GEN.1.1']),
    ...sourceHitsFromCanonicalIds('reference', ['REV.1.1'])
  ]
  for (const input of [hits, [...hits].reverse()]) {
    const candidates = fuseSourceHits(input, 60)
    for (const ordered of [
      candidates,
      buildFusionDebug(input, 60).fused,
      expandAdjacentCandidates([...candidates].reverse(), () => null, 2, 8)
    ]) {
      expect(ordered.map((c) => c.canonicalVerseId)).toEqual(['REV.1.1', 'GEN.1.1', 'ROM.1.1'])
    }
  }
})

it('shares rank for equal evidence without rounding away close scores', () => {
  expect(competitionRanks([])).toEqual([])
  expect(competitionRanks([-4, -4, -4, -3.999, -2, -2])).toEqual([1, 1, 1, 4, 5, 5])
  expect(competitionRanks([8090, 8090, 8089, 8089])).toEqual([1, 1, 3, 3])
})
