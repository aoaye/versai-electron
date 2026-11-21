import { detectMentionedTranslation } from '../../src/shared/liveSuggestions/translationMentions'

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
