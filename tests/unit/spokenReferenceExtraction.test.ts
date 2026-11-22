import { createRetrievalEngine } from '../../src/main/retrieval/retrievalEngine'
import { UtteranceAssembler } from '../../src/shared/liveSuggestions/utteranceAssembler'
import {
  parseEmbeddedSpokenReferences,
  parseReferenceQuery
} from '../../src/shared/referenceParser'
import { profileForSurface } from '../../src/shared/retrieval/retrievalProfile'
import type { BookResolver } from '../../src/shared/scriptureReference'

const BOOKS: Record<string, { bookNumber: number; bookName: string; bookId: string }> = {
  genesis: { bookNumber: 1, bookName: 'Genesis', bookId: 'GEN' },
  habakkuk: { bookNumber: 35, bookName: 'Habakkuk', bookId: 'HAB' },
  matthew: { bookNumber: 40, bookName: 'Matthew', bookId: 'MAT' },
  john: { bookNumber: 43, bookName: 'John', bookId: 'JHN' },
  romans: { bookNumber: 45, bookName: 'Romans', bookId: 'ROM' },
  philippians: { bookNumber: 50, bookName: 'Philippians', bookId: 'PHP' },
  '1 thessalonians': { bookNumber: 52, bookName: '1 Thessalonians', bookId: '1TH' },
  thessalonians: { bookNumber: 52, bookName: '1 Thessalonians', bookId: '1TH' },
  philemon: { bookNumber: 57, bookName: 'Philemon', bookId: 'PHM' }
}

const resolveBook: BookResolver = (raw) => BOOKS[raw.trim().toLowerCase()] ?? null

describe('parseEmbeddedSpokenReferences (AI-15)', () => {
  it('extracts spoken references with leading/trailing prose, shorthand separators, and number words', () => {
    expect(
      parseEmbeddedSpokenReferences('so open to Matthew 14 5 Ecclesiastes', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['MAT.14.5'])

    expect(
      parseEmbeddedSpokenReferences('read Romans 15 v 4 and pray', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['ROM.15.4'])

    expect(
      parseEmbeddedSpokenReferences('turn to John 3 16 today', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['JHN.3.16'])

    expect(
      parseEmbeddedSpokenReferences('1 Thessalonians five verse two', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['1TH.5.2'])

    const punctuated = parseReferenceQuery('Genesis chapter 3 verse 2.', resolveBook)
    expect(punctuated.ok).toBe(true)
    if (punctuated.ok) {
      expect(punctuated.value.canonicalIds).toEqual(['GEN.3.2'])
    }

    const typedPunctuated = parseReferenceQuery('John 3:16.', resolveBook)
    expect(typedPunctuated.ok).toBe(true)
    if (typedPunctuated.ok) {
      expect(typedPunctuated.value.canonicalIds).toEqual(['JHN.3.16'])
    }

    expect(
      parseEmbeddedSpokenReferences('first the salonians, five verse two.', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['1TH.5.2'])
  })

  it('triggers UtteranceAssembler immediately when provisionalTail contains a spoken reference', () => {
    let now = 1000
    const assembler = new UtteranceAssembler({ clock: { nowMs: () => now } })
    now = 2000
    const trigger = assembler.ingest({
      display: { committedText: '', provisionalTail: 'Genesis chapter 3 verse 2' },
      retrieval: { committedText: '' },
      revision: null,
      policyId: 'streaming-direct'
    })
    expect(trigger).not.toBeNull()
    expect(trigger?.queryText).toBe('Genesis chapter 3 verse 2')
  })

  it('normalizes phonetic ASR aliases only when followed by chapter/verse numbers', () => {
    expect(
      parseEmbeddedSpokenReferences('first the salonians five verse two', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['1TH.5.2'])

    expect(
      parseEmbeddedSpokenReferences('romance 2 2', resolveBook).flatMap((r) => r.canonicalIds)
    ).toEqual(['ROM.2.2'])

    expect(
      parseEmbeddedSpokenReferences('file from book 3', resolveBook).flatMap((r) => r.canonicalIds)
    ).toEqual(['HAB.3.1'])

    expect(
      parseEmbeddedSpokenReferences('have a cook 3 2', resolveBook).flatMap((r) => r.canonicalIds)
    ).toEqual(['HAB.3.2'])

    expect(
      parseEmbeddedSpokenReferences('fill up beans 4 13', resolveBook).flatMap(
        (r) => r.canonicalIds
      )
    ).toEqual(['PHP.4.13'])

    expect(
      parseEmbeddedSpokenReferences('fill lemon 1 6', resolveBook).flatMap((r) => r.canonicalIds)
    ).toEqual(['PHM.1.6'])

    expect(parseEmbeddedSpokenReferences('a romance novel', resolveBook)).toEqual([])
    expect(parseEmbeddedSpokenReferences('a file from book club', resolveBook)).toEqual([])
    expect(parseEmbeddedSpokenReferences('have a cook at home', resolveBook)).toEqual([])
    expect(parseEmbeddedSpokenReferences('fill up beans in a pot', resolveBook)).toEqual([])
  })

  it('recovers near-miss, chapter-only, and single-chapter references in retrievalEngine with parseEmbedded wired', async () => {
    const validVerses = new Set([
      'GEN.1.1',
      'GEN.15.1',
      'GEN.15.21',
      'GEN.16.2',
      'GEN.16.22',
      'HAB.1.1',
      'HAB.3.1',
      'MAT.1.1',
      'MAT.14.5',
      'ROM.1.1',
      'ROM.2.2',
      'PHM.1.1',
      'PHM.1.3'
    ])
    const engine = createRetrievalEngine({
      profileFor: profileForSurface,
      parse: (input) => parseReferenceQuery(input, resolveBook),
      parseEmbedded: (input) => parseEmbeddedSpokenReferences(input, resolveBook),
      lexicalSearch: () => [],
      semanticSearch: async () => null,
      getOrdinal: (id) => (validVerses.has(id) ? 1 : null)
    })

    const nearMiss = await engine.search({ query: 'Genesis 15 verse 22', surface: 'live' })
    expect(nearMiss.candidates.map((c) => c.canonicalVerseId)).toEqual(
      expect.arrayContaining(['GEN.15.21', 'GEN.16.2'])
    )
    expect(nearMiss.candidates.map((c) => c.canonicalVerseId)).not.toContain('GEN.15.22')

    const chapterOnly = await engine.search({ query: 'open to Habakkuk 3', surface: 'live' })
    expect(chapterOnly.candidates.map((c) => c.canonicalVerseId)).toContain('HAB.3.1')

    const embedded = await engine.search({
      query: 'so open to Matthew 14 5 and romance 2 2',
      surface: 'live'
    })
    expect(embedded.candidates.map((c) => c.canonicalVerseId)).toEqual(
      expect.arrayContaining(['MAT.14.5', 'ROM.2.2'])
    )

    const singleChapter = await engine.search({ query: 'Philemon 3', surface: 'live' })
    expect(singleChapter.candidates.map((c) => c.canonicalVerseId)).toContain('PHM.1.3')
    expect(singleChapter.candidates.map((c) => c.canonicalVerseId)).not.toContain('PHM.3.1')

    const invalidChapter = await engine.search({ query: 'Genesis 99:1', surface: 'live' })
    expect(invalidChapter.candidates.map((c) => c.canonicalVerseId)).not.toContain('GEN.99.1')
  })
})
