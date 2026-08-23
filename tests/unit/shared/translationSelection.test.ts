import {
  formatTranslationLabel,
  readTranslationLabelFormat,
  resolveTranslationDisplay,
  resolveTranslationSelection,
  shouldFetchSecondaryVerses
} from '../../../src/shared/translationSelection'

describe('resolveTranslationSelection', () => {
  const installed = ['ESV', 'KJV', 'NIV']

  it('falls back to the lowest id when primary is unset', () => {
    expect(
      resolveTranslationSelection(installed, {
        primaryTranslationId: null,
        secondaryTranslationId: null
      })
    ).toEqual({ primaryTranslationId: 'ESV', secondaryTranslationId: null })
  })

  it('is deterministic regardless of installed list order', () => {
    const shuffled = ['NIV', 'KJV', 'ESV']
    expect(
      resolveTranslationSelection(shuffled, {
        primaryTranslationId: null,
        secondaryTranslationId: null
      }).primaryTranslationId
    ).toBe('ESV')
  })

  it('drops ids that are not installed', () => {
    expect(
      resolveTranslationSelection(installed, {
        primaryTranslationId: 'NASB',
        secondaryTranslationId: 'KJV'
      })
    ).toEqual({ primaryTranslationId: 'ESV', secondaryTranslationId: 'KJV' })
  })

  it('clears secondary when it equals primary', () => {
    expect(
      resolveTranslationSelection(installed, {
        primaryTranslationId: 'KJV',
        secondaryTranslationId: 'KJV'
      })
    ).toEqual({ primaryTranslationId: 'KJV', secondaryTranslationId: null })
  })

  it('clears secondary when it is uninstalled', () => {
    expect(
      resolveTranslationSelection(['KJV'], {
        primaryTranslationId: 'KJV',
        secondaryTranslationId: 'ESV'
      })
    ).toEqual({ primaryTranslationId: 'KJV', secondaryTranslationId: null })
  })
  it('clears secondary after primary fallback when they would match', () => {
    expect(
      resolveTranslationSelection(['ESV', 'KJV'], {
        primaryTranslationId: 'NASB',
        secondaryTranslationId: 'ESV'
      })
    ).toEqual({ primaryTranslationId: 'ESV', secondaryTranslationId: null })
  })
})

describe('resolveTranslationDisplay', () => {
  it('falls back to primary when secondary is not configured', () => {
    expect(resolveTranslationDisplay('both', false)).toBe('primary')
    expect(resolveTranslationDisplay('secondary', false)).toBe('primary')
  })

  it('preserves the profile mode when secondary exists', () => {
    expect(resolveTranslationDisplay('both', true)).toBe('both')
    expect(resolveTranslationDisplay('secondary', true)).toBe('secondary')
  })
})

describe('shouldFetchSecondaryVerses', () => {
  it('returns false without a secondary translation', () => {
    expect(shouldFetchSecondaryVerses(null, [{ translationDisplay: 'both' }])).toBe(false)
  })

  it('returns true when any output requests secondary or both', () => {
    expect(
      shouldFetchSecondaryVerses('ESV', [
        { translationDisplay: 'primary' },
        { translationDisplay: 'both' }
      ])
    ).toBe(true)
  })

  it('returns false when all outputs are primary-only', () => {
    expect(
      shouldFetchSecondaryVerses('ESV', [
        { translationDisplay: 'primary' },
        { translationDisplay: 'primary' }
      ])
    ).toBe(false)
  })
})

describe('readTranslationLabelFormat', () => {
  it('prefers translationLabelFormat over legacy bibleVersionDisplay', () => {
    expect(
      readTranslationLabelFormat({ translationLabelFormat: 'name', bibleVersionDisplay: 'id' })
    ).toBe('name')
  })

  it('reads legacy bibleVersionDisplay when new field is absent', () => {
    expect(readTranslationLabelFormat({ bibleVersionDisplay: 'name' })).toBe('name')
  })
})

describe('formatTranslationLabel', () => {
  const translation = { id: 'KJV', name: 'King James Version' }

  it('uses id by default', () => {
    expect(formatTranslationLabel(translation, 'id')).toBe('KJV')
  })

  it('uses full name when requested', () => {
    expect(formatTranslationLabel(translation, 'name')).toBe('King James Version')
  })
})
