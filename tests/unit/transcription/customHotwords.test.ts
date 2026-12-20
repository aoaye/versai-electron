import {
  MAX_ALIASES_PER_ENTRY,
  MAX_CUSTOM_HOTWORDS,
  MAX_HOTWORD_TERM_LENGTH,
  customHotwordCanonicals,
  normalizeCustomHotwordsSetting,
  parseCustomHotwords,
  serializeCustomHotwords
} from '../../../src/shared/transcription/customHotwords'

describe('customHotwords', () => {
  it('parses plain lines, comma-separated terms, aliases, and ignores comments', () => {
    const parsed = parseCustomHotwords(`
      # Church names
      Livingstone Church = living stone church, livingston church
      Pastor Adeyemi, Grace Chapel

      Shiloh Campus = shylo campus
    `)
    expect(parsed.truncatedCount).toBe(0)
    expect(parsed.entries).toEqual([
      {
        canonical: 'Livingstone Church',
        aliases: ['living stone church', 'livingston church']
      },
      { canonical: 'Pastor Adeyemi', aliases: [] },
      { canonical: 'Grace Chapel', aliases: [] },
      { canonical: 'Shiloh Campus', aliases: ['shylo campus'] }
    ])
    expect(customHotwordCanonicals(parsed.entries)).toEqual([
      'Livingstone Church',
      'Pastor Adeyemi',
      'Grace Chapel',
      'Shiloh Campus'
    ])
  })

  it('skips malformed alias lines and deduplicates case-insensitively with alias merging', () => {
    const parsed = parseCustomHotwords(
      [
        '= orphan alias',
        'Empty Alias =',
        'A = B = C',
        'Livingstone Church = living stone church',
        'livingstone church = livingston church, livingstone church, living stone church',
        'Valid Term = ,'
      ].join('\n')
    )

    expect(parsed.entries).toEqual([
      {
        canonical: 'Livingstone Church',
        aliases: ['living stone church', 'livingston church']
      }
    ])
  })

  it('enforces MAX_CUSTOM_HOTWORDS and MAX_HOTWORD_TERM_LENGTH', () => {
    const overLimit = Array.from({ length: MAX_CUSTOM_HOTWORDS + 5 }, (_, i) => `Term ${i + 1}`)
    const parsed = parseCustomHotwords(overLimit.join('\n'))
    expect(parsed.entries).toHaveLength(MAX_CUSTOM_HOTWORDS)
    expect(parsed.truncatedCount).toBe(5)

    const longName = 'A'.repeat(MAX_HOTWORD_TERM_LENGTH + 20)
    const longParsed = parseCustomHotwords(longName)
    expect(longParsed.entries[0]?.canonical).toHaveLength(MAX_HOTWORD_TERM_LENGTH)
  })

  it('round-trips serialization and safely normalizes non-string values', () => {
    const entries = parseCustomHotwords(
      'Livingstone Church = living stone church, livingston church\nGrace Chapel'
    ).entries
    expect(serializeCustomHotwords(entries)).toBe(
      'Livingstone Church = living stone church, livingston church\nGrace Chapel'
    )
    expect(normalizeCustomHotwordsSetting(null)).toBe('')
    expect(normalizeCustomHotwordsSetting(42)).toBe('')
    expect(normalizeCustomHotwordsSetting('  Pastor   Adeyemi  ')).toBe('Pastor Adeyemi')
  })

  it('strips control characters, normalizes curly apostrophes, and caps aliases per entry', () => {
    const manyAliases = Array.from(
      { length: MAX_ALIASES_PER_ENTRY + 4 },
      (_, i) => `alias ${i + 1}`
    )
    const parsed = parseCustomHotwords(
      `Pastor\u0000 Adeyemi\u007f = pastor’s adeyemi, ${manyAliases.join(', ')}`
    )
    expect(parsed.entries[0]?.canonical).toBe('Pastor Adeyemi')
    expect(parsed.entries[0]?.aliases).toHaveLength(MAX_ALIASES_PER_ENTRY)
    expect(parsed.entries[0]?.aliases[0]).toBe("pastor's adeyemi")
  })
})
