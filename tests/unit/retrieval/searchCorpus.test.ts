import {
  DEFAULT_MAX_SEARCH_TRANSLATIONS,
  resolveSearchTranslationIds
} from '../../../src/shared/retrieval/searchCorpus'
import { DESIGNATED_PIVOT_ID } from '../../../src/shared/retrieval/types'

describe('resolveSearchTranslationIds (VRS-133)', () => {
  it('automatic defaults to display + pivot, capped', () => {
    expect(
      resolveSearchTranslationIds({
        mode: 'automatic',
        displayTranslationId: 'KJV',
        installedIds: ['KJV', 'WEB', 'NIV', 'ESV'],
        maxSearchTranslations: 2
      })
    ).toEqual(['KJV', DESIGNATED_PIVOT_ID])
  })

  it('current uses only the display translation', () => {
    expect(
      resolveSearchTranslationIds({
        mode: 'current',
        displayTranslationId: 'KJV',
        installedIds: ['KJV', 'WEB']
      })
    ).toEqual(['KJV'])
  })

  it('selected uses explicit ids and falls back to display when empty', () => {
    expect(
      resolveSearchTranslationIds({
        mode: 'selected',
        displayTranslationId: 'KJV',
        selectedIds: ['NIV', 'ESV'],
        installedIds: ['KJV', 'NIV', 'ESV', 'WEB']
      })
    ).toEqual(['NIV', 'ESV'])
    expect(
      resolveSearchTranslationIds({
        mode: 'selected',
        displayTranslationId: 'KJV',
        selectedIds: [],
        installedIds: ['KJV', 'WEB']
      })
    ).toEqual(['KJV'])
  })

  it('filters to installed ids and defaults max to 3', () => {
    expect(DEFAULT_MAX_SEARCH_TRANSLATIONS).toBe(3)
    expect(
      resolveSearchTranslationIds({
        mode: 'selected',
        displayTranslationId: 'KJV',
        selectedIds: ['MISSING', 'WEB'],
        installedIds: ['WEB', 'KJV']
      })
    ).toEqual(['WEB'])
  })
})
