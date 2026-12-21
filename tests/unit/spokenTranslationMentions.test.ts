import {
  detectMentionedTranslation,
  matchInstalledTranslation
} from '../../src/shared/liveSuggestions/translationMentions'

describe('detectMentionedTranslation', () => {
  it('detects abbreviated and spoken Bible translation names', () => {
    expect(detectMentionedTranslation('open to John 3:16 in the KJV')).toBe('KJV')
    expect(detectMentionedTranslation('read from the New International Version')).toBe('NIV')
    expect(detectMentionedTranslation('let us check The Message Bible')).toBe('MSG')
    expect(detectMentionedTranslation('read from the MSG today')).toBe('MSG')
    expect(detectMentionedTranslation('turn to RVR1960 please')).toBe('RVR1960')
  })

  it('ignores common sermon words like "the message of hope" or "the web"', () => {
    expect(detectMentionedTranslation('hear the message of the cross today')).toBeNull()
    expect(detectMentionedTranslation('search the web for notes')).toBeNull()
    expect(detectMentionedTranslation('turn up the amp on stage')).toBeNull()
  })

  it('returns the most recently mentioned translation and null when none present', () => {
    expect(detectMentionedTranslation('compare KJV with the ESV')).toBe('ESV')
    expect(detectMentionedTranslation('for God so loved the world')).toBeNull()
    expect(detectMentionedTranslation('   ')).toBeNull()
  })
})

describe('matchInstalledTranslation (VRS-361)', () => {
  const installed = [
    { id: 'kjv', name: 'King James Version' },
    { id: 'niv', name: 'New International Version' },
    { id: 'nlt', name: 'New Living Translation' },
    { id: 'esv', name: 'English Standard Version' },
    { id: 'custom-tx', name: 'Church Study Bible' }
  ]

  it('matches exact IDs, spaced spoken acronyms, full names, and custom installed Bibles', () => {
    expect(matchInstalledTranslation('NIV', installed)).toEqual({
      status: 'installed',
      translation: installed[1],
      canonicalCode: 'NIV'
    })
    expect(matchInstalledTranslation('n i v', installed)).toEqual({
      status: 'installed',
      translation: installed[1],
      canonicalCode: 'NIV'
    })
    expect(matchInstalledTranslation('New Living Translation', installed)).toEqual({
      status: 'installed',
      translation: installed[2],
      canonicalCode: 'NLT'
    })
    expect(matchInstalledTranslation('k j v', installed)).toEqual({
      status: 'installed',
      translation: installed[0],
      canonicalCode: 'KJV'
    })
    expect(matchInstalledTranslation('the Church Study Bible', installed)).toEqual({
      status: 'installed',
      translation: installed[4],
      canonicalCode: 'CUSTOM-TX'
    })
  })

  it('reports recognized-but-uninstalled translations and rejects ordinary English phrases', () => {
    expect(matchInstalledTranslation('Douay-Rheims', installed)).toEqual({
      status: 'not_installed',
      requestedCode: 'DRB',
      requestedName: 'Douay-Rheims'
    })
    expect(matchInstalledTranslation('MSG', installed)).toEqual({
      status: 'not_installed',
      requestedCode: 'MSG',
      requestedName: 'The Message'
    })
    expect(matchInstalledTranslation('the message', installed)).toEqual({
      status: 'unrecognized'
    })
    expect(matchInstalledTranslation('good news', installed)).toEqual({
      status: 'unrecognized'
    })
    expect(matchInstalledTranslation('passion', installed)).toEqual({
      status: 'unrecognized'
    })
    expect(matchInstalledTranslation('net', installed)).toEqual({
      status: 'unrecognized'
    })
    expect(matchInstalledTranslation('NET Bible', installed)).toEqual({
      status: 'not_installed',
      requestedCode: 'NET',
      requestedName: 'New English Translation'
    })
    expect(matchInstalledTranslation('the message bible', installed)).toEqual({
      status: 'not_installed',
      requestedCode: 'MSG',
      requestedName: 'The Message'
    })
    expect(matchInstalledTranslation('the version of the story', installed)).toEqual({
      status: 'unrecognized'
    })
    expect(matchInstalledTranslation('next point', installed)).toEqual({
      status: 'unrecognized'
    })
    expect(matchInstalledTranslation('   ', installed)).toEqual({
      status: 'unrecognized'
    })
  })
})
