import { normalizeScriptureBrowseMode } from '../../../src/shared/scriptureBrowseMode'

describe('normalizeScriptureBrowseMode', () => {
  it('defaults missing and invalid values to chapter', () => {
    expect(normalizeScriptureBrowseMode(undefined)).toBe('chapter')
    expect(normalizeScriptureBrowseMode(null)).toBe('chapter')
    expect(normalizeScriptureBrowseMode('chapter')).toBe('chapter')
    expect(normalizeScriptureBrowseMode('Chapter')).toBe('chapter')
    expect(normalizeScriptureBrowseMode(true)).toBe('chapter')
  })

  it('keeps a stored continuous preference', () => {
    expect(normalizeScriptureBrowseMode('continuous')).toBe('continuous')
  })
})
