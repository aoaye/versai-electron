import {
  normalizeBookAlias,
  resolveAliasLanguageTag
} from '../../../src/shared/bookAliasNormalization'

describe('bookAliasNormalization', () => {
  it('normalizes case, whitespace, and trimming', () => {
    expect(normalizeBookAlias('  Jn  ')).toBe('jn')
    expect(normalizeBookAlias('1   Samuel')).toBe('1 samuel')
    expect(normalizeBookAlias('')).toBe('')
  })

  it('maps ISO 639-2 eng and BCP 47 regional tags to en', () => {
    expect(resolveAliasLanguageTag('eng')).toBe('en')
    expect(resolveAliasLanguageTag('en-GB')).toBe('en')
    expect(resolveAliasLanguageTag(null)).toBe('en')
    expect(resolveAliasLanguageTag(undefined)).toBe('en')
  })

  it('preserves non-English primary language subtags', () => {
    expect(resolveAliasLanguageTag('es')).toBe('es')
    expect(resolveAliasLanguageTag('es-MX')).toBe('es')
  })
})
