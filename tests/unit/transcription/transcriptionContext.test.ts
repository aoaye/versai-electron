import {
  buildTranscriptionContext,
  modeFromProjectItemType,
  recentTokensFromCommitted
} from '../../../src/shared/transcriptionContext'

describe('buildTranscriptionContext', () => {
  it('puts later layers later in vocabulary so current and recent win de-dupe order', () => {
    const context = buildTranscriptionContext({
      global: ['Genesis'],
      session: ['Easter Sunday'],
      mode: 'general',
      current: ['Welcome'],
      recent: ['grace']
    })
    expect(context.vocabulary).toEqual([
      'Genesis',
      'Easter Sunday',
      'spoken word',
      'Welcome',
      'grace'
    ])
  })

  it('includes injected book aliases in the payload when scripture mode is active', () => {
    const context = buildTranscriptionContext(
      { mode: 'scripture', session: ['Morning worship'] },
      { bookDisplayNames: ['John', 'Genesis'] }
    )
    expect(context.vocabulary).toEqual(
      expect.arrayContaining(['John', 'Genesis', 'Bible scripture', 'Morning worship'])
    )
  })

  it('lets later layers win when the same term appears earlier', () => {
    const context = buildTranscriptionContext({
      global: ['John'],
      mode: 'general',
      current: ['John']
    })
    expect(context.vocabulary?.filter((term) => term === 'John')).toHaveLength(1)
    expect(context.vocabulary?.[context.vocabulary.length - 2]).toBe('spoken word')
    expect(context.vocabulary?.at(-1)).toBe('John')
  })

  it('keeps later layers when vocabulary is capped', () => {
    const context = buildTranscriptionContext(
      {
        global: ['Genesis'],
        session: ['Series'],
        mode: 'general',
        current: ['Welcome'],
        recent: ['grace']
      },
      { maxVocabulary: 3 }
    )
    expect(context.vocabulary).toEqual(['spoken word', 'Welcome', 'grace'])
    expect(context.vocabulary).not.toContain('Genesis')
  })

  it('omits book aliases when scripture mode is not active', () => {
    const context = buildTranscriptionContext(
      { mode: 'song', session: ['How Great Thou Art'] },
      { bookDisplayNames: ['John'] }
    )
    expect(context.vocabulary).not.toContain('John')
    expect(context.vocabulary).toEqual(
      expect.arrayContaining(['song lyrics', 'How Great Thou Art'])
    )
  })
})

describe('recentTokensFromCommitted', () => {
  it('keeps the last N tokens', () => {
    expect(recentTokensFromCommitted('one two three four', 2)).toEqual(['three', 'four'])
  })
})

describe('modeFromProjectItemType', () => {
  it('maps agenda item types', () => {
    expect(modeFromProjectItemType('scripture')).toBe('scripture')
    expect(modeFromProjectItemType('song')).toBe('song')
    expect(modeFromProjectItemType('presentation')).toBe('sermon')
    expect(modeFromProjectItemType('other')).toBe('general')
  })
})
