import { inspectLiveWording } from '../../../src/main/retrieval/liveQueryEvidence'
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
