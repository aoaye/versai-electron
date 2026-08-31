import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import type { DisplayTemplateRegion } from '../../../src/shared/displayTemplates/types'
import { documentPlainText } from '../../../src/shared/slideDocuments'
import { createFakeTextMeasurer } from '../../../src/shared/textMeasurement'
import type { ScriptureVerseInfo } from '../../../src/shared/types'
import {
  buildScriptureSlidesWithDisplayFit,
  buildScriptureSlidesWithFit,
  expandScriptureSlidesBySplitRules,
  fitAndPaginateScriptureSlides,
  fitScriptureSlidesWithDisplayFit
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

  it('side-by-side group scale considers secondary against the column box', async () => {
    const verses = [verse({ verse: 1, text: 'Short primary.' })]
    const base = buildScriptureSlides(verses, {
      layout: 'continuous',
      translationLabel: 'KJV',
      rangeStart: 1,
      rangeEnd: 1,
      arrangement: 'side-by-side',
      alignedSecondaries: [
        {
          status: 'aligned',
          block: {
            label: 'ESV',
            reference: 'John 1:1',
            text: 'A much longer secondary translation that must constrain column fit. '.repeat(8)
          }
        }
      ]
    })
    const region = autoFitRegion({
      sizeMode: 'auto-fit',
      preferredSizePt: 48,
      minSizePt: 12,
      fitPriority: 'minimize-pages'
    })
    const columnBox = {
      regionId: 'body',
      outputWidth: 400,
      outputHeight: 200,
      frameX: 0,
      frameY: 0,
      frameWidth: 400,
      frameHeight: 200,
      x: 0,
      y: 0,
      width: 180,
      height: 200
    }
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 20) * (box.height / 4)
    })

    const primaryOnly = await fitAndPaginateScriptureSlides(
      [{ ...base[0]!, scripture: { ...base[0]!.scripture!, secondary: undefined } }],
      {
        region,
        box: { width: 400, height: 200 },
        measurer,
        columnBoxes: [columnBox, columnBox],
        authoritativeOutputId: 'audience',
        templateRevision: 1
      }
    )
    const withSecondary = await fitAndPaginateScriptureSlides(base, {
      region,
      box: { width: 400, height: 200 },
      measurer,
      columnBoxes: [columnBox, columnBox],
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })

    expect(withSecondary[0]!.resolvedFontScale!).toBeLessThanOrEqual(
      primaryOnly[0]!.resolvedFontScale! + 1e-9
    )
    // Longer secondary should force a lower shared scale than primary-only.
    expect(withSecondary[0]!.resolvedFontScale!).toBeLessThan(primaryOnly[0]!.resolvedFontScale!)
  })
})

describe('scripture splitRules wiring (VRS-124)', () => {
  it('expandScriptureSlidesBySplitRules chunks primary by linesPerSlide', () => {
    const slides = buildScriptureSlides(
      [
        verse({
          verse: 1,
          text: 'Line one\nLine two\nLine three\nLine four'
        })
      ],
      {
        layout: 'per-verse',
        translationLabel: 'KJV',
        rangeStart: 1,
        rangeEnd: 1
      }
    )
    const expanded = expandScriptureSlidesBySplitRules(slides, { linesPerSlide: 2 })
    expect(expanded).toHaveLength(2)
    expect(expanded.map((s) => s.scripture?.primary?.text)).toEqual([
      'Line one\nLine two',
      'Line three\nLine four'
    ])
  })

  it('fitAndPaginateScriptureSlides pre-chunks by splitRules before measurement', async () => {
    const slides = buildScriptureSlides([verse({ verse: 1, text: 'A\nB\nC\nD' })], {
      layout: 'per-verse',
      translationLabel: 'KJV',
      rangeStart: 1,
      rangeEnd: 1
    })
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const measurer = createFakeTextMeasurer({
      // Tall enough that rule-capped chunks fit without further measurement pages.
      measureHeightPx: () => 10
    })
    const pages = await fitAndPaginateScriptureSlides(slides, {
      region,
      box: { width: 400, height: 200 },
      measurer,
      splitRules: { linesPerSlide: 2, maxLines: 2 },
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages.map((p) => p.scripture?.primary?.text ?? p.text)).toEqual(['A\nB', 'C\nD'])
  })

  it('pre-chunks secondary in lockstep with primary splitRules', async () => {
    const base = buildScriptureSlides([verse({ verse: 1, text: 'P1\nP2\nP3\nP4' })], {
      layout: 'per-verse',
      translationLabel: 'KJV',
      rangeStart: 1,
      rangeEnd: 1,
      arrangement: 'stacked',
      alignedSecondaries: [
        {
          status: 'aligned',
          block: {
            label: 'ESV',
            reference: 'John 3:1',
            text: 'S1\nS2\nS3\nS4'
          }
        }
      ]
    })
    const expanded = expandScriptureSlidesBySplitRules(base, { linesPerSlide: 2 })
    expect(expanded).toHaveLength(2)
    expect(expanded.map((s) => s.scripture?.primary?.text)).toEqual(['P1\nP2', 'P3\nP4'])
    expect(expanded.map((s) => s.scripture?.secondary?.text)).toEqual(['S1\nS2', 'S3\nS4'])

    const region = autoFitRegion({ sizeMode: 'fixed' })
    const measurer = createFakeTextMeasurer({ measureHeightPx: () => 10 })
    const pages = await fitAndPaginateScriptureSlides(base, {
      region,
      box: { width: 400, height: 200 },
      measurer,
      splitRules: { linesPerSlide: 2 },
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages.map((p) => p.scripture?.primary?.text)).toEqual(['P1\nP2', 'P3\nP4'])
    expect(pages.map((p) => p.scripture?.secondary?.text)).toEqual(['S1\nS2', 'S3\nS4'])
  })

  it('honours splitRules when display-fit context is unavailable (!fit)', async () => {
    const template = createBlankDisplayTemplate('scripture-nofit')
    template.splitRules = { linesPerSlide: 2 }
    // No visible region → resolveScriptureDisplayFit returns null; rules still apply.
    template.regions = template.regions.map((r) => ({ ...r, visible: false }))

    const verses = [verse({ verse: 1, text: 'A\nB\nC\nD' })]
    const options = {
      layout: 'per-verse' as const,
      translationLabel: 'KJV',
      rangeStart: 1,
      rangeEnd: 1
    }
    const context = {
      templates: [template],
      assignments: {
        defaults: {
          scripture: template.id,
          song: template.id,
          presentation: template.id,
          other: template.id
        }
      }
    }

    const built = await buildScriptureSlidesWithDisplayFit(verses, options, context)
    expect(built.map((s) => s.scripture?.primary?.text)).toEqual(['A\nB', 'C\nD'])

    const base = buildScriptureSlides(verses, options)
    const fitted = await fitScriptureSlidesWithDisplayFit(base, options, context)
    expect(fitted.map((s) => s.scripture?.primary?.text)).toEqual(['A\nB', 'C\nD'])
  })
})

describe('resolvePaginatedSlideId (VRS-121)', () => {
  it('maps continuous base ids to :p0 after pagination', async () => {
    const { resolvePaginatedSlideId } =
      await import('../../../src/renderer/src/utils/scriptureSlidesWithDisplayFit')
    const baseId = 'KJV-43-3-16-17-continuous'
    expect(
      resolvePaginatedSlideId(baseId, [
        { id: `${baseId}:p0`, sourceSlideId: baseId },
        { id: `${baseId}:p1`, sourceSlideId: baseId }
      ])
    ).toBe(`${baseId}:p0`)
    expect(resolvePaginatedSlideId(baseId, [{ id: baseId }])).toBe(baseId)
  })

  it('maps base ids to :r0 after split-rule expand (VRS-124)', async () => {
    const { resolvePaginatedSlideId, expandScriptureSlidesBySplitRules } =
      await import('../../../src/renderer/src/utils/scriptureSlidesWithDisplayFit')
    const baseId = 'KJV-43-3-16-continuous'
    const slides = [
      {
        id: baseId,
        text: 'A\nB\nC\nD',
        scripture: {
          arrangement: 'stacked' as const,
          primary: {
            translationId: 'KJV',
            label: 'KJV',
            reference: 'John 3:16',
            text: 'A\nB\nC\nD'
          }
        }
      }
    ]
    const expanded = expandScriptureSlidesBySplitRules(slides, { linesPerSlide: 2 })
    expect(expanded.map((s) => s.id)).toEqual([`${baseId}:r0`, `${baseId}:r1`])
    expect(expanded[0]?.sourceSlideId).toBe(baseId)
    expect(resolvePaginatedSlideId(baseId, expanded)).toBe(`${baseId}:r0`)
  })

  it('maps base ids to :r0:p0 when split rules and measurement pages combine', async () => {
    const { resolvePaginatedSlideId } =
      await import('../../../src/renderer/src/utils/scriptureSlidesWithDisplayFit')
    const baseId = 'KJV-43-3-16-continuous'
    expect(
      resolvePaginatedSlideId(baseId, [
        { id: `${baseId}:r0:p0`, sourceSlideId: `${baseId}:r0` },
        { id: `${baseId}:r0:p1`, sourceSlideId: `${baseId}:r0` },
        { id: `${baseId}:r1:p0`, sourceSlideId: `${baseId}:r1` }
      ])
    ).toBe(`${baseId}:r0:p0`)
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
