import {
  inspectLiveWording,
  scoreLiveCandidateOverlap
} from '../../../src/main/retrieval/liveQueryEvidence'
import { createRetrievalEngine } from '../../../src/main/retrieval/retrievalEngine'
import { V1_LIVE_RETRIEVAL_PROFILE } from '../../../src/shared/retrieval/retrievalProfile'
import { SuggestionTracker } from '../../../src/shared/liveSuggestions/suggestionTracker'
import { getSqlite } from '../../../src/db/db'
import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'

describe('live wording evidence from installed translations', () => {
  beforeAll(() => {
    createTestDatabase({ seedCanonical: false, finalizeCanonical: false })
    const insert = getSqlite().prepare(
      "INSERT INTO scripture_fts(source, translation_id, canonical_verse_id, search_text) VALUES ('verse',?,?,?)"
    )
    insert.run('KJV', 'JHN.11.35', 'jesus wept')
    insert.run('KJV', '1TH.5.17', 'pray without ceasing')
    insert.run('ALT', 'GEN.1.1', 'jesus wept')
    insert.run('KJV', 'LUK.1.30', 'fear not mary')
    for (let i = 1; i <= 9; i++) insert.run('KJV', 'ISA.40.' + i, 'fear not my servant')
  })
  afterAll(closeActiveTestDatabase)
  it('distinguishes a unique complete verse and reported wording', () => {
    expect(inspectLiveWording('And Jesus wept.', ['KJV']).exact[0]?.canonicalVerseId).toBe(
      'JHN.11.35'
    )
    expect(inspectLiveWording('The film was called And Jesus Wept', ['KJV']).reported).toBe(true)
    expect(inspectLiveWording('He denied that Jesus wept', ['KJV']).reported).toBe(true)
    expect(
      inspectLiveWording('The last line, "pray without ceasing", was a spelling exercise', ['KJV'])
        .exact
    ).toHaveLength(0)
    expect(inspectLiveWording('Jesus wept', ['ALT', 'KJV']).exact).toHaveLength(0)
  })
  it('resolves a repeated short phrase only when the nearby chapter has one match', () => {
    expect(inspectLiveWording('fear not', ['KJV']).ambiguous).toBe(true)
    expect(inspectLiveWording('fear not', ['KJV'], 'LUK.1.26').exact[0].canonicalVerseId).toBe(
      'LUK.1.30'
    )
    expect(inspectLiveWording('fear not', ['KJV'], 'ISA.40.5').ambiguous).toBe(true)
    expect(inspectLiveWording('fear not', ['KJV'], 'JHN.11.35').ambiguous).toBe(true)
    expect(inspectLiveWording('“fear” NOT OR * NEAR()', ['KJV']).exact).toHaveLength(0)
  })
})

describe('scoreLiveCandidateOverlap (VRS-354)', () => {
  beforeAll(() => {
    createTestDatabase({ seedCanonical: true })
    const db = getSqlite()
    const now = Date.now()
    db.prepare(
      'INSERT OR IGNORE INTO bible_translations (id, name, language, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run('WEB', 'World English Bible', 'English', now, now)
    db.prepare(
      `INSERT INTO bible_verses (id, translation_id, book_number, chapter, verse, text, normalized_text, search_text, canonical_verse_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'WEB-43-3-16',
      'WEB',
      43,
      3,
      16,
      'For God so loved the world, that he gave his one and only born Son, that whoever believes in him should not perish, but have eternal life.',
      'for god so loved the world that he gave his one and only born son that whoever believes in him should not perish but have eternal life',
      'for god so loved the world that he gave his one and only born son that whoever believes in him should not perish but have eternal life',
      'JHN.3.16'
    )
  })

  afterAll(closeActiveTestDatabase)

  it('scores high content-word overlap for a cross-translation NIV quote of WEB JHN.3.16', () => {
    const result = scoreLiveCandidateOverlap(
      'for god so loved the world that he gave his one and only son',
      ['JHN.3.16'],
      ['WEB']
    ).get('JHN.3.16')
    expect(result?.count).toBeGreaterThanOrEqual(5)
    expect(result?.overlap).toBeGreaterThanOrEqual(0.45)
  })

  it('returns low overlap for unrelated sermon speech and missing verses', () => {
    const unrelated = scoreLiveCandidateOverlap(
      'thank you sound team let us check the microphones',
      ['JHN.3.16'],
      ['WEB']
    ).get('JHN.3.16')
    expect(unrelated?.count ?? 0).toBe(0)
    expect(unrelated?.overlap ?? 0).toBe(0)

    const missing = scoreLiveCandidateOverlap('for god so loved the world', ['REV.22.21'], ['WEB'])
    expect(missing.size).toBe(0)
  })

  it('promotes cross-translation NIV John 3:16 against WEB via retrievalEngine + SuggestionTracker and abstains on sermon speech', async () => {
    const engine = createRetrievalEngine({
      profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [],
      semanticSearch: async (query) => {
        if (query.includes('so loved')) {
          return [
            {
              source: 'semantic',
              canonicalVerseId: 'JHN.3.17',
              rank: 1,
              semanticScore: 0.68,
              semanticMargin: 0.02
            },
            {
              source: 'semantic',
              canonicalVerseId: 'JHN.3.16',
              rank: 2,
              semanticScore: 0.66
            }
          ]
        }
        return [
          {
            source: 'semantic',
            canonicalVerseId: 'JHN.3.16',
            rank: 2,
            semanticScore: 0.65
          }
        ]
      },
      getOrdinal: () => null,
      scoreLiveCandidateOverlap
    })

    const tracker = new SuggestionTracker({}, { nowMs: () => 1_000 })
    const nivResult = await engine.search({
      query: 'for god so loved the world that he gave his one and only son',
      surface: 'live',
      translationIds: ['WEB']
    })
    const jhn16 = nivResult.candidates.find((c) => c.canonicalVerseId === 'JHN.3.16')
    expect(jhn16?.lexicalOverlapCount).toBeGreaterThanOrEqual(5)
    const promoted = tracker.ingest({ candidates: nivResult.candidates })
    expect(promoted.some((c) => c.canonicalVerseId === 'JHN.3.16')).toBe(true)

    const sermonTracker = new SuggestionTracker({}, { nowMs: () => 2_000 })
    const sermonResult = await engine.search({
      query: 'thank you sound team let us check the microphones',
      surface: 'live',
      translationIds: ['WEB']
    })
    expect(sermonResult.candidates[0]?.lexicalOverlapCount ?? 0).toBe(0)
    expect(sermonTracker.ingest({ candidates: sermonResult.candidates })).toEqual([])

    const spanEngine = createRetrievalEngine({
      profileFor: () => V1_LIVE_RETRIEVAL_PROFILE,
      parse: () => ({ ok: false, error: { code: 'empty', message: '', start: 0, end: 0 } }),
      lexicalSearch: () => [],
      semanticSearch: async () => [
        { source: 'semantic', canonicalVerseId: 'JHN.3.15', rank: 1, semanticScore: 0.68 },
        { source: 'semantic', canonicalVerseId: 'JHN.3.16', rank: 2, semanticScore: 0.66 },
        { source: 'semantic', canonicalVerseId: 'JHN.3.17', rank: 3, semanticScore: 0.65 }
      ],
      getOrdinal: (id) => ({ 'JHN.3.15': 100, 'JHN.3.16': 101, 'JHN.3.17': 102 })[id] ?? null,
      scoreLiveCandidateOverlap
    })
    const spanResult = await spanEngine.search({
      query: 'for god so loved the world that he gave his one and only son',
      surface: 'live',
      translationIds: ['WEB']
    })
    expect(spanResult.candidates[0]?.canonicalVerseId).toBe('JHN.3.15')
    expect(spanResult.candidates[0]?.spanEndVerseId).toBe('JHN.3.17')
    expect(spanResult.candidates[0]?.lexicalOverlapCount).toBeGreaterThanOrEqual(5)
  })
})
