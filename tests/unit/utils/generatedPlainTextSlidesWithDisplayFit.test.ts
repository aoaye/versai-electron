import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import {
  BUILTIN_TEMPLATE_IDS,
  defaultDisplayTemplateAssignments,
  normaliseDisplayTemplates,
  resolveDisplayTemplate
} from '../../../src/shared/displayTemplates'
import { documentPlainText } from '../../../src/shared/slideDocuments'
import { createFakeTextMeasurer } from '../../../src/shared/textMeasurement'
import type { DisplayTemplateRegion } from '../../../src/shared/displayTemplates/types'
import type { ProjectSlide } from '../../../src/shared/types'
import {
  fitAndPaginateGeneratedPlainTextSlides,
  expandSlidesBySplitRules,
  isAuthoredSlideExemptFromGeneratedPagination,
  withGeneratedRoleContent
} from '../../../src/renderer/src/utils/generatedPlainTextSlidesWithDisplayFit'
import { lyricsToSlides } from '../../../src/renderer/src/utils/lyricsToSlides'
import { lyricsToSlidesWithFit } from '../../../src/renderer/src/utils/lyricsToSlides'

function fixedRegion(overrides: Partial<DisplayTemplateRegion> = {}): DisplayTemplateRegion {
  const base = createBlankDisplayTemplate('plain-fit').regions[0]!
  return {
    ...base,
    sizeMode: 'fixed',
    preferredSizePt: 48,
    minSizePt: 12,
    ...overrides
  }
}

describe('generated plain-text display fit (VRS-123)', () => {
  it('isAuthoredSlideExemptFromGeneratedPagination covers elements and legacy layouts', () => {
    expect(isAuthoredSlideExemptFromGeneratedPagination({ id: 'a', text: 'x' })).toBe(false)
    expect(
      isAuthoredSlideExemptFromGeneratedPagination({
        id: 'a',
        text: 'x',
        elements: [{ type: 'text', x: 0, y: 0, w: 100, h: 20, text: 'hi' }]
      })
    ).toBe(true)
    expect(
      isAuthoredSlideExemptFromGeneratedPagination({
        id: 'a',
        text: 'x',
        layout: 'split-horizontal'
      })
    ).toBe(true)
    expect(
      isAuthoredSlideExemptFromGeneratedPagination({ id: 'a', text: 'x', layout: 'text-only' })
    ).toBe(false)
  })

  it('withGeneratedRoleContent stamps body/title/caption when provided', () => {
    const slide = withGeneratedRoleContent(
      { id: '1', text: 'Welcome everyone' },
      { title: 'Welcome', caption: 'Welcome everyone' }
    )
    expect(slide.roleContent).toEqual({
      body: 'Welcome everyone',
      title: 'Welcome',
      caption: 'Welcome everyone'
    })
  })

  it('fitAndPaginateGeneratedPlainTextSlides paginates other/presentation overflow', async () => {
    const region = fixedRegion()
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 30) * box.height
    })
    const long =
      'This is a long announcement that will not fit in a tiny fixed body region and must paginate into multiple pages for the congregation.'
    const slides: ProjectSlide[] = [{ id: 'other-1', text: long }]

    const pages = await fitAndPaginateGeneratedPlainTextSlides(
      slides,
      {
        region,
        box: { width: 400, height: 60 },
        measurer,
        authoritativeOutputId: 'audience',
        templateRevision: 1
      },
      'other'
    )
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.every((p) => typeof p.pageIndex === 'number')).toBe(true)
    expect(pages.every((p) => p.sourceSlideId === 'other-1')).toBe(true)

    const presentationPages = await fitAndPaginateGeneratedPlainTextSlides(
      slides,
      {
        region,
        box: { width: 400, height: 60 },
        measurer,
        authoritativeOutputId: 'audience',
        templateRevision: 1
      },
      'presentation'
    )
    expect(presentationPages.length).toBeGreaterThan(1)
  })

  it('never paginates authored element slides', async () => {
    const region = fixedRegion()
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 10) * box.height
    })
    const authored: ProjectSlide[] = [
      {
        id: 'deck-1',
        text: 'Authored long text that would otherwise overflow and paginate',
        elements: [{ type: 'text', x: 0, y: 0, w: 100, h: 40, text: 'Authored' }]
      }
    ]
    const result = await fitAndPaginateGeneratedPlainTextSlides(authored, {
      region,
      box: { width: 400, height: 40 },
      measurer
    })
    expect(result).toEqual(authored)
  })

  it('expandSlidesBySplitRules never rewrites authored slides', () => {
    const authored: ProjectSlide[] = [
      {
        id: 'deck-1',
        text: 'A\nB\nC\nD',
        elements: [{ type: 'text', x: 0, y: 0, w: 100, h: 20, text: 'A\nB\nC\nD' }]
      }
    ]
    expect(expandSlidesBySplitRules(authored, { linesPerSlide: 2 })).toEqual(authored)
  })

  it('fitAndPaginate applies splitRules before measurement pagination', async () => {
    const region = fixedRegion()
    const measurer = createFakeTextMeasurer({
      // Tall enough that rule-capped two-line chunks fit without further pages.
      measureHeightPx: () => 10
    })
    const slides: ProjectSlide[] = [{ id: 'ann-1', text: 'A\nB\nC\nD' }]
    const pages = await fitAndPaginateGeneratedPlainTextSlides(slides, {
      region,
      box: { width: 400, height: 200 },
      measurer,
      splitRules: { linesPerSlide: 2 }
    })
    expect(pages.map((p) => p.text)).toEqual(['A\nB', 'C\nD'])
  })

  it('lyrics path resolves song assignment row (not presentation)', () => {
    const assignments = defaultDisplayTemplateAssignments()
    assignments.defaults = {
      ...assignments.defaults,
      song: BUILTIN_TEMPLATE_IDS.lowerThird,
      presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen
    }
    const resolved = resolveDisplayTemplate({
      assignments,
      outputId: 'audience',
      contentType: 'song'
    })
    expect(resolved.id).toBe(BUILTIN_TEMPLATE_IDS.lowerThird)
    expect(resolved.id).not.toBe(BUILTIN_TEMPLATE_IDS.presentationFullscreen)
  })

  it('lyricsToSlidesWithFit still paginates long lyrics (song production path)', async () => {
    const region = fixedRegion()
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 30) * box.height
    })
    const longStanza =
      'Amazing grace how sweet the sound that saved a wretch like me I once was lost but now am found was blind but now I see through many dangers toils and snares'
    const slides = await lyricsToSlidesWithFit(longStanza, 'song-long', {
      region,
      box: { width: 400, height: 60 },
      measurer,
      sourceGroupId: 'lyrics:song-long',
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(slides.length).toBeGreaterThan(1)
    expect(slides.every((s) => s.sourceSlideId === 'song-long-1')).toBe(true)

    // Display-fit wrapper stamps song role content before fit
    const withRoles = lyricsToSlides(longStanza, 'song-roles').map((s) =>
      withGeneratedRoleContent(s, { title: 'Amazing Grace' })
    )
    expect(withRoles[0]?.roleContent?.title).toBe('Amazing Grace')
  })

  it('stamps generatedContentType song so transient preview resolves the song row', async () => {
    const { fitGeneratedPlainTextSlidesWithDisplayFit } =
      await import('../../../src/renderer/src/utils/generatedPlainTextSlidesWithDisplayFit')
    const slides = await fitGeneratedPlainTextSlidesWithDisplayFit(
      [{ id: 's1', text: 'Short lyric line' }],
      { contentType: 'song' }
    )
    expect(slides[0]?.generatedContentType).toBe('song')
    const resolved = resolveDisplayTemplate({
      templates: normaliseDisplayTemplates(undefined),
      assignments: {
        defaults: {
          song: BUILTIN_TEMPLATE_IDS.lowerThird,
          presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen
        }
      },
      outputId: 'audience',
      slide: slides[0],
      contentType: slides[0]?.generatedContentType
    })
    expect(resolved.id).toBe(BUILTIN_TEMPLATE_IDS.lowerThird)
  })
})
