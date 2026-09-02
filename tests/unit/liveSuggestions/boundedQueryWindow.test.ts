import { buildBoundedQueryWindow } from '../../../src/shared/liveSuggestions/boundedQueryWindow'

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
