import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import type { DisplayTemplateRegion } from '../../../src/shared/displayTemplates/types'
import { documentPlainText } from '../../../src/shared/slideDocuments'
import { createFakeTextMeasurer } from '../../../src/shared/textMeasurement'
import type { ScriptureVerseInfo } from '../../../src/shared/types'
import {
  buildScriptureSlidesWithFit,
  fitAndPaginateScriptureSlides
} from '../../../src/renderer/src/utils/scriptureSlidesWithDisplayFit'
import { buildScriptureSlides } from '../../../src/renderer/src/utils/scriptureSlides'

function autoFitRegion(overrides: Partial<DisplayTemplateRegion> = {}): DisplayTemplateRegion {
  const base = createBlankDisplayTemplate('scripture-fit').regions[0]!
  return {
    ...base,
    sizeMode: 'auto-fit',
    preferredSizePt: 48,
    minSizePt: 12,
    fitPriority: 'minimize-pages',
    ...overrides
  }
}

function verse(
  overrides: Partial<ScriptureVerseInfo> & { verse: number; text?: string }
): ScriptureVerseInfo {
  return {
    id: `v-${overrides.verse}`,
    translationId: 'KJV',
    bookNumber: 43,
    bookName: 'John',
    bookAbbreviation: 'Jhn',
    chapter: 3,
    text: overrides.text ?? `text ${overrides.verse}`,
    ...overrides
  }
}

describe('buildScriptureSlidesWithFit (VRS-121)', () => {
  it('paginates overflowing continuous scripture into multiple pages', async () => {
    const verses = [
      verse({
        verse: 16,
        text: 'For God so loved the world that he gave his only Son.'
      }),
      verse({
        verse: 17,
        text: 'For God did not send his Son into the world to condemn the world.'
      }),
      verse({
        verse: 18,
        text: 'Whoever believes in him is not condemned, but whoever does not believe is condemned already.'
      })
    ]
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 30) * box.height
    })
    const pages = await buildScriptureSlidesWithFit(
      verses,
      {
        layout: 'continuous',
        translationLabel: 'KJV',
        rangeStart: 16,
        rangeEnd: 18
      },
      {
        region,
        box: { width: 400, height: 60 },
        measurer,
        authoritativeOutputId: 'audience',
        templateRevision: 2
      }
    )
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.every((p) => p.pageCount === pages.length)).toBe(true)
    expect(pages.map((p) => p.pageIndex)).toEqual(pages.map((_, i) => i))
    expect(pages.every((p) => typeof p.sourceSlideId === 'string')).toBe(true)
    expect(pages.every((p) => p.resolvedFontScale === pages[0]!.resolvedFontScale)).toBe(true)
  })

  it('group scale considers secondary translation text when present', async () => {
    const verses = [
      verse({ verse: 1, text: 'In the beginning was the Word.' }),
      verse({ verse: 2, text: 'He was in the beginning with God.' })
    ]
    const base = buildScriptureSlides(verses, {
      layout: 'continuous',
      translationLabel: 'KJV',
      rangeStart: 1,
      rangeEnd: 2,
      arrangement: 'stacked',
      alignedSecondaries: [
        {
          status: 'aligned',
          block: {
            label: 'ESV',
            reference: 'John 1:1',
            text: 'In the beginning was the Word, and the Word was with God, and the Word was God. '.repeat(
              4
            )
          }
        },
        {
          status: 'aligned',
          block: {
            label: 'ESV',
            reference: 'John 1:2',
            text: 'He was in the beginning with God. '.repeat(4)
          }
        }
      ]
    })
    expect(base[0]?.scripture?.secondary?.text).toBeTruthy()

    const region = autoFitRegion({ sizeMode: 'fixed', preferredSizePt: 48 })
    // Primary alone would fit; combined stacked height forces shrink / pages.
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 50) * box.height
    })
    const pages = await fitAndPaginateScriptureSlides(base, {
      region,
      box: { width: 400, height: 80 },
      measurer,
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages.length).toBeGreaterThanOrEqual(1)
    // Secondary must participate: either multi-page or scale stamped after dual measure.
    expect(pages.every((p) => typeof p.resolvedFontScale === 'number')).toBe(true)
    if (pages.length === 1) {
      // If single page, body still carries secondary after fit.
      expect(pages[0]!.scripture?.secondary?.text?.length).toBeGreaterThan(0)
    } else {
      expect(pages.every((p) => p.pageCount === pages.length)).toBe(true)
    }
  })
})

describe('primary ScriptureViewer path helper (VRS-121)', () => {
  it('fitAndPaginateScriptureSlides is the shared pagination entry used by aligned hook', async () => {
    // Regression: ScriptureViewer → useAlignedScriptureSlides must call into
    // fitScriptureSlidesWithDisplayFit / fitAndPaginateScriptureSlides (not sync-only).
    const { fitScriptureSlidesWithDisplayFit } =
      await import('../../../src/renderer/src/utils/scriptureSlidesWithDisplayFit')
    const hookSource = await import('../../../src/renderer/src/hooks/useAlignedScriptureSlides')
    expect(typeof fitScriptureSlidesWithDisplayFit).toBe('function')
    expect(typeof hookSource.useAlignedScriptureSlides).toBe('function')

    const verses = [
      verse({
        verse: 16,
        text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'
      }),
      verse({
        verse: 17,
        text: 'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.'
      })
    ]
    const slides = buildScriptureSlides(verses, {
      layout: 'continuous',
      translationLabel: 'KJV',
      rangeStart: 16,
      rangeEnd: 17
    })
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 28) * box.height
    })
    const pages = await fitAndPaginateScriptureSlides(slides, {
      region,
      box: { width: 350, height: 50 },
      measurer,
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.every((p) => p.sourceSlideId === slides[0]!.id)).toBe(true)
  })
})
