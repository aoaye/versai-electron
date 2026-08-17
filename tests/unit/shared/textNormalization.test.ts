import { normalizeVerseText, toSearchText } from '../../../src/shared/textNormalization'

describe('textNormalization', () => {
  it('folds curly quotes, accents, and em dashes', () => {
    const raw = 'Caf\u00e9 \u2014 \u201Cfaith\u201D'
    expect(normalizeVerseText(raw)).toBe('cafe - "faith"')
  })

  it('removes importer verse-number artifacts', () => {
    const raw = '[1] In the beginning^2 God created (3) the heavens'
    expect(normalizeVerseText(raw)).toBe('in the beginning god created the heavens')
  })

  it('builds search text without apostrophes for contraction matching', () => {
    const normalized = normalizeVerseText("don't favour")
    expect(toSearchText(normalized)).toBe('dont favour')
  })

  it('does not mutate the raw input string', () => {
    const raw = 'Raw \u201CText\u201D'
    const snapshot = raw
    normalizeVerseText(raw)
    expect(raw).toBe(snapshot)
  })
})
