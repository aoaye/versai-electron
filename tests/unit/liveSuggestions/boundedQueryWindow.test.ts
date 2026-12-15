import {
  buildBoundedQueryWindow,
  buildSegmentSubQueries
} from '../../../src/shared/liveSuggestions/boundedQueryWindow'

describe('buildBoundedQueryWindow (VRS-315)', () => {
  it('returns empty query for blank input', () => {
    expect(
      buildBoundedQueryWindow({
        committed: '',
        provisional: '',
        queryOriginCommittedLength: 0,
        maxQueryWords: 10,
        maxQueryChars: 100
      }).queryText
    ).toBe('')
  })

  it('respects query origin committed length', () => {
    const result = buildBoundedQueryWindow({
      committed: 'stale opening words turn to romans eight',
      provisional: '',
      queryOriginCommittedLength: 'stale opening words '.length,
      maxQueryWords: 20,
      maxQueryChars: 200
    })
    expect(result.queryText).toBe('turn to romans eight')
    expect(result.queryText).not.toContain('stale opening')
  })
})

describe('buildSegmentSubQueries (VRS-356)', () => {
  it('splits multi-sentence paragraphs and isolates explicit references from semantic quotes', () => {
    const text =
      'Turn to John 3:16, and in the beginning God created the heavens and the earth. Later we also read Romans 8:28.'
    const subQueries = buildSegmentSubQueries(text, {
      maxQueryWords: 48,
      maxQueryChars: 400,
      hasReferenceCue: (s) => /\b(?:John|Romans)\s+\d+:\d+/i.test(s)
    })
    expect(subQueries).toEqual([
      'Turn to John 3:16',
      'in the beginning God created the heavens and the earth.',
      'Later we also read Romans 8:28.'
    ])
  })

  it('does not split comma-separated spoken scripture numbers or verse lists', () => {
    const subQueries = buildSegmentSubQueries(
      'Open to first the salonians, five verse two and John 3:16, 17.',
      {
        maxQueryWords: 48,
        maxQueryChars: 400,
        hasReferenceCue: () => true
      }
    )
    expect(subQueries).toEqual(['Open to first the salonians, five verse two and John 3:16, 17.'])
  })

  it('uses overlapping windows on long unpunctuated run-on speech and caps at maxSubQueries', () => {
    const words = Array.from({ length: 70 }, (_, i) => `word${i}`)
    words[2] = 'John'
    words[3] = '3:16'
    words[67] = 'Romans'
    words[68] = '8:28'
    const subQueries = buildSegmentSubQueries(words.join(' '), {
      maxQueryWords: 28,
      maxQueryChars: 220,
      maxSubQueries: 4,
      hasReferenceCue: (s) => /John 3:16|Romans 8:28/.test(s)
    })
    expect(subQueries.length).toBeLessThanOrEqual(4)
    expect(subQueries.some((q) => q.includes('John 3:16'))).toBe(true)
    expect(subQueries.some((q) => q.includes('Romans 8:28'))).toBe(true)
  })

  it('preserves abbreviated citations, uncapitalized post-period continuations, and tight maxQueryChars tails', () => {
    const abbrev = buildSegmentSubQueries('Read Gen. 1:1 and Ps. 23:1. Turn to 1 Cor. 13:4.', {
      maxQueryWords: 48,
      maxQueryChars: 400,
      hasReferenceCue: (s) => /\d+:\d+/.test(s)
    })
    expect(abbrev.some((q) => q.includes('Gen. 1:1'))).toBe(true)
    expect(abbrev.some((q) => q.includes('Ps. 23:1'))).toBe(true)
    expect(abbrev.some((q) => q.includes('1 Cor. 13:4'))).toBe(true)

    const lowercaseSplit = buildSegmentSubQueries(
      'Turn to John 3:16. for we know that all things work together for good.',
      {
        maxQueryWords: 48,
        maxQueryChars: 400,
        hasReferenceCue: (s) => /John 3:16/.test(s)
      }
    )
    expect(lowercaseSplit).toEqual([
      'Turn to John 3:16',
      'for we know that all things work together for good.'
    ])

    const tightChars = Array.from({ length: 22 }, (_, i) => `longword${i}`).join(' ')
    const windows = buildSegmentSubQueries(tightChars, {
      maxQueryWords: 32,
      maxQueryChars: 120
    })
    expect(windows.at(-1)).toContain('longword21')
  })
})
