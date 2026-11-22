import { buildScriptureSlidesFromCurrentSettings } from '../../../src/renderer/src/hooks/useAlignedScriptureSlides'
import { useBibleStore } from '../../../src/renderer/src/stores/bibleStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import * as alignedBuilder from '../../../src/renderer/src/utils/buildAlignedScriptureSlides'
import type { ScriptureVerseInfo } from '../../../src/shared/types'

const SAMPLE_VERSES: ScriptureVerseInfo[] = [
  {
    id: 1,
    bookNumber: 43,
    bookName: 'John',
    chapter: 3,
    verse: 16,
    text: 'For God so loved the world...'
  }
]

describe('buildScriptureSlidesFromCurrentSettings (CLN-21)', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    useBibleStore.setState({
      installedBibles: [
        {
          id: 'kjv',
          name: 'King James Version',
          abbreviation: 'KJV',
          language: 'en',
          filePath: 'kjv.sqlite',
          isDefault: true
        },
        {
          id: 'esv',
          name: 'English Standard Version',
          abbreviation: 'ESV',
          language: 'en',
          filePath: 'esv.sqlite',
          isDefault: false
        }
      ]
    })
    useSettingsStore.setState({
      primaryTranslationId: 'kjv',
      secondaryTranslationId: null,
      translationLabelFormat: 'id',
      scriptureVerseLayout: 'one-per-slide',
      scriptureDualArrangement: 'stacked'
    })
  })

  it('returns an empty array when given zero verses', async () => {
    await expect(buildScriptureSlidesFromCurrentSettings([])).resolves.toEqual([])
  })

  it('builds single-translation fitted scripture slides when secondaryTranslationId is null', async () => {
    const alignSpy = jest.spyOn(alignedBuilder, 'buildAlignedScriptureSlides')
    const slides = await buildScriptureSlidesFromCurrentSettings(SAMPLE_VERSES, 'John 3:16')

    expect(alignSpy).not.toHaveBeenCalled()
    expect(slides).toHaveLength(1)
    expect(slides[0].text).toContain('For God so loved the world...')
    expect(slides[0].text).toContain('John 3:16')
    expect(slides[0].scripture?.primary.reference).toBe('John 3:16')
  })

  it('invokes buildAlignedScriptureSlides with secondaryTranslationId and secondaryTranslationLabel when dual-translation is active', async () => {
    useSettingsStore.setState({
      primaryTranslationId: 'kjv',
      secondaryTranslationId: 'esv',
      scriptureDualArrangement: 'side-by-side'
    })
    const alignSpy = jest.spyOn(alignedBuilder, 'buildAlignedScriptureSlides').mockResolvedValue([
      {
        id: 'dual-1',
        text: 'For God so loved the world...',
        reference: 'John 3:16 (kjv / esv)',
        scripture: {
          kind: 'dual',
          arrangement: 'side-by-side',
          primary: {
            translationLabel: 'kjv',
            reference: 'John 3:16',
            text: 'For God so loved the world...'
          },
          secondary: {
            translationLabel: 'esv',
            reference: 'John 3:16',
            text: 'For God so loved the world, that he gave his only Son...',
            status: 'aligned'
          }
        }
      }
    ])

    const slides = await buildScriptureSlidesFromCurrentSettings(SAMPLE_VERSES, 'John 3:16')

    expect(alignSpy).toHaveBeenCalledTimes(1)
    expect(alignSpy).toHaveBeenCalledWith(
      SAMPLE_VERSES,
      expect.objectContaining({
        secondaryTranslationId: 'esv',
        translationLabel: 'kjv',
        secondaryTranslationLabel: 'esv',
        arrangement: 'side-by-side',
        referenceLabel: 'John 3:16'
      })
    )
    expect(slides).toHaveLength(1)
    expect(slides[0].scripture?.kind).toBe('dual')
  })
})
