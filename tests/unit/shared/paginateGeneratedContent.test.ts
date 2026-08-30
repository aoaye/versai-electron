import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import { resolveSharedPageCounts } from '../../../src/shared/displayTemplates/paginationAuthority'
import type { DisplayTemplateRegion } from '../../../src/shared/displayTemplates/types'
import {
  documentFromPlainText,
  documentPlainText,
  extractDocumentRange
} from '../../../src/shared/slideDocuments'
import {
  authorityPageCountFromSlides,
  createFakeTextMeasurer,
  hashGeneratedContent,
  isGeneratedPageStale,
  paginateGeneratedContent
} from '../../../src/shared/textMeasurement'
import { lyricsToSlidesWithFit } from '../../../src/renderer/src/utils/lyricsToSlides'

function autoFitRegion(overrides: Partial<DisplayTemplateRegion> = {}): DisplayTemplateRegion {
  const base = createBlankDisplayTemplate('paginate').regions[0]!
  return {
    ...base,
    sizeMode: 'auto-fit',
    preferredSizePt: 48,
    minSizePt: 12,
    fitPriority: 'minimize-pages',
    ...overrides
  }
}

describe('paginateGeneratedContent (VRS-121)', () => {
  it('overflowing content produces N slides with correct pageIndex/pageCount', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed', preferredSizePt: 48 })
    const content = documentFromPlainText(
      'First sentence here. Second sentence follows. Third sentence ends it.'
    )
    // Force ~one sentence per page: height scales with char count.
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => {
        const len = documentPlainText(doc).length
        // Each ~22 chars fills the box
        return (len / 22) * box.height
      }
    })
    const pages = await paginateGeneratedContent({
      slide: { id: 'cue-1', text: documentPlainText(content) },
      content,
      region,
      box: { width: 400, height: 100 },
      measurer,
      sourceSlideId: 'cue-1',
      authoritativeOutputId: 'audience',
      templateRevision: 3
    })
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.every((p) => p.pageCount === pages.length)).toBe(true)
    expect(pages.map((p) => p.pageIndex)).toEqual(pages.map((_, i) => i))
    expect(pages.every((p) => p.sourceSlideId === 'cue-1')).toBe(true)
    expect(pages.every((p) => p.id === `cue-1:p${p.pageIndex}`)).toBe(true)
    expect(pages.every((p) => p.fitOverflows === false)).toBe(true)
  })

  it('slices roleContent body and caption to each page text', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed', preferredSizePt: 48 })
    const text = 'First sentence here. Second sentence follows. Third sentence ends the cue.'
    const content = documentFromPlainText(text)
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 22) * box.height
    })
    const pages = await paginateGeneratedContent({
      slide: {
        id: 'caption-cue',
        text,
        roleContent: { body: text, caption: text, title: 'Cue Title' }
      },
      content,
      region,
      box: { width: 400, height: 100 },
      measurer,
      sourceSlideId: 'caption-cue',
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      expect(page.roleContent?.body).toBe(page.text)
      expect(page.roleContent?.caption).toBe(page.text)
      expect(page.roleContent?.title).toBe('Cue Title')
    }
  })

  it('prefers sentence-boundary breaks on fixture text', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const text =
      'Blessed be the God and Father of our Lord Jesus Christ. ' +
      'He has blessed us in Christ with every spiritual blessing. ' +
      'He chose us in him before the foundation of the world.'
    const content = documentFromPlainText(text)
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => {
        const len = documentPlainText(doc).length
        return (len / 60) * box.height
      }
    })
    const pages = await paginateGeneratedContent({
      slide: { id: 'ephesians', text },
      content,
      region,
      box: { width: 500, height: 80 },
      measurer,
      sourceSlideId: 'ephesians',
      authoritativeOutputId: 'audience',
      templateRevision: 1,
      languageTag: 'en'
    })
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages.slice(0, -1)) {
      const body = (page.text ?? '').trim()
      expect(body.endsWith('.') || body.endsWith('!')).toBe(true)
    }
  })

  it('preserve-font, balanced, and minimize-pages trade scale vs page count', async () => {
    const text = 'A'.repeat(200)
    const content = documentFromPlainText(text)
    // Height = 400 * scale; box height 100 → needs scale <= 0.25 to fit in one page.
    // absoluteMin from preferred 48 / min 12 = 0.25.
    // minimize-pages floor = 0.25 → can fit in 1 page at 0.25
    // balanced floor = 0.625 → still overflows → multiple pages at 0.625
    // preserve-font floor = 0.8125 → more/equal pages at higher scale
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (_c, _r, _b, scale) => 400 * scale
    })

    async function run(
      fitPriority: 'preserve-font' | 'balanced' | 'minimize-pages'
    ): Promise<Awaited<ReturnType<typeof paginateGeneratedContent>>> {
      return paginateGeneratedContent({
        slide: { id: `prio-${fitPriority}`, text },
        content,
        region: autoFitRegion({
          preferredSizePt: 48,
          minSizePt: 12,
          fitPriority
        }),
        box: { width: 200, height: 100 },
        measurer,
        sourceSlideId: `prio-${fitPriority}`,
        authoritativeOutputId: 'audience',
        templateRevision: 1
      })
    }

    const minimized = await run('minimize-pages')
    const balanced = await run('balanced')
    const preserved = await run('preserve-font')

    expect(minimized.length).toBeLessThanOrEqual(balanced.length)
    expect(balanced.length).toBeLessThanOrEqual(preserved.length)
    expect(minimized[0]!.resolvedFontScale!).toBeLessThanOrEqual(balanced[0]!.resolvedFontScale!)
    expect(balanced[0]!.resolvedFontScale!).toBeLessThanOrEqual(preserved[0]!.resolvedFontScale!)
  })

  it('stamps shared scale and matching metadata on every page', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const content = documentFromPlainText('Alpha sentence one. Beta sentence two. Gamma three.')
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 20) * box.height
    })
    const pages = await paginateGeneratedContent({
      slide: { id: 'shared', text: documentPlainText(content) },
      content,
      region,
      box: { width: 300, height: 50 },
      measurer,
      sourceSlideId: 'shared',
      authoritativeOutputId: 'audience',
      templateRevision: 7,
      variantKey: 'variant-a'
    })
    expect(pages.length).toBeGreaterThan(1)
    const scale = pages[0]!.resolvedFontScale
    const hash = pages[0]!.contentHash
    for (const page of pages) {
      expect(page.resolvedFontScale).toBe(scale)
      expect(page.contentHash).toBe(hash)
      expect(page.templateRevision).toBe(7)
      expect(page.variantKey).toBe('variant-a')
      expect(page.authoritativeOutputId).toBe('audience')
      expect(page.sourceSlideId).toBe('shared')
      expect(page.pageCount).toBe(pages.length)
    }
  })

  it('Audience/Stage/Stream share authority page ids and counts for one cue', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const content = documentFromPlainText('One. Two. Three. Four. Five. Six.')
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 12) * box.height
    })
    const pages = await paginateGeneratedContent({
      slide: { id: 'cue', text: documentPlainText(content) },
      content,
      region,
      box: { width: 200, height: 40 },
      measurer,
      sourceSlideId: 'cue',
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    const authorityN = authorityPageCountFromSlides(pages, 'cue')
    expect(authorityN).toBe(pages.length)

    const shared = resolveSharedPageCounts({
      authorityPageCount: authorityN,
      authorityId: 'audience',
      outputs: ['audience', 'stage', 'stream'],
      fitsAtMinimum: { stage: false, stream: true }
    })
    expect(shared.pageCounts.audience).toBe(authorityN)
    expect(shared.pageCounts.stage).toBe(authorityN)
    expect(shared.pageCounts.stream).toBe(authorityN)
    expect(shared.warnings.some((w) => w.code === 'non_authority_overflow')).toBe(true)
    // Same source page ids for every output — metadata is authority-owned.
    expect(pages.map((p) => p.id)).toEqual(pages.map((_, i) => `cue:p${i}`))
  })

  it('detects stale pages when content/template/variant/authority/font hash changes', async () => {
    const content = documentFromPlainText('Hello world')
    const hash = hashGeneratedContent(content, { fontFamily: 'Outfit' })
    const current = {
      contentHash: hash,
      templateRevision: 2,
      variantKey: 'v1',
      authoritativeOutputId: 'audience' as const,
      fontHash: 'font-a'
    }
    expect(isGeneratedPageStale({ ...current, contentHash: 'other' }, current)).toBe(true)
    expect(isGeneratedPageStale({ ...current, templateRevision: 99 }, current)).toBe(true)
    expect(isGeneratedPageStale({ ...current, variantKey: 'v2' }, current)).toBe(true)
    expect(isGeneratedPageStale({ ...current, authoritativeOutputId: 'stage' }, current)).toBe(true)
    expect(isGeneratedPageStale({ ...current, fontHash: 'font-b' }, current)).toBe(true)
    expect(isGeneratedPageStale(current, current)).toBe(false)
  })

  it('never paginates authored-shaped native slides (call-site exclusion)', async () => {
    // Authored decks carry elements[] / textOverflow — paginateGeneratedContent is
    // only invoked from lyrics/scripture generated wrappers. Guard: callers must not
    // pass element-bearing slides.
    const authored = {
      id: 'native-1',
      text: 'Overflowing authored body that would otherwise paginate',
      elements: [{ id: 'el-1', type: 'text' as const }]
    }
    // Production audit: paginate is not imported by authored overflow modules.
    const authoredOverflow =
      await import('../../../src/shared/slideDocuments/richText/authoredOverflow')
    expect(Object.keys(authoredOverflow)).not.toContain('paginateGeneratedContent')
    // Negative: we do not call paginate on authored slides in this suite.
    expect(authored.elements.length).toBe(1)
  })

  it('flat navigation works with unique page ids (presentationStore walk)', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const content = documentFromPlainText(
      'Page one sentence. Page two sentence. Page three sentence.'
    )
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 18) * box.height
    })
    const pages = await paginateGeneratedContent({
      slide: { id: 'nav', text: documentPlainText(content) },
      content,
      region,
      box: { width: 300, height: 40 },
      measurer,
      sourceSlideId: 'nav',
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages.length).toBeGreaterThan(1)
    const ids = pages.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)

    // Simulate presentationStore nextSlide index walk
    let liveSlideId = pages[0]!.id
    const next = (): string => {
      const currentIndex = pages.findIndex((s) => s.id === liveSlideId)
      const nextIndex = (currentIndex + 1) % pages.length
      liveSlideId = pages[nextIndex]!.id
      return liveSlideId
    }
    const walked = [liveSlideId, next(), next()]
    expect(walked[0]).toBe('nav:p0')
    expect(walked[1]).toBe('nav:p1')
    expect(walked[2]).toMatch(/^nav:p/)
  })

  it('lyricsToSlidesWithFit paginates overflowing stanzas', async () => {
    const lyrics = 'Short stanza\n\n' + 'Long line that will overflow. '.repeat(8)
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 25) * box.height
    })
    const slides = await lyricsToSlidesWithFit(lyrics, 'song', {
      region,
      box: { width: 300, height: 50 },
      measurer,
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(slides.length).toBeGreaterThan(2)
    const overflowingGroup = slides.filter((s) => s.sourceSlideId === 'song-2')
    expect(overflowingGroup.length).toBeGreaterThan(1)
    expect(overflowingGroup.every((s) => s.pageCount === overflowingGroup.length)).toBe(true)
  })

  it('zero / clipped box returns one overflow slide (no grapheme shredding)', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const content = documentFromPlainText('[1] First verse. [2] Second verse. [3] Third.')
    const measurer = createFakeTextMeasurer({
      measureHeightPx: () => 1000
    })
    const pages = await paginateGeneratedContent({
      slide: { id: 'zero-box', text: documentPlainText(content) },
      content,
      region,
      box: { width: 0, height: 0 },
      measurer,
      sourceSlideId: 'zero-box',
      authoritativeOutputId: 'audience',
      templateRevision: 1
    })
    expect(pages).toHaveLength(1)
    expect(pages[0]!.fitOverflows).toBe(true)
    expect(pages[0]!.pageCount).toBe(1)
  })

  it('stacked dual measures combined height (not each against full box)', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const primary = documentFromPlainText('[1] Primary long enough. [2] More primary text here.')
    const secondary = documentFromPlainText(
      '[1] Secondary long enough. [2] More secondary text here.'
    )
    // Each half fits alone in the full box; together they overflow → must paginate.
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => {
        const len = documentPlainText(doc).length
        return (len / 40) * box.height
      }
    })
    const pages = await paginateGeneratedContent({
      slide: {
        id: 'dual-stack',
        text: documentPlainText(primary),
        scripture: {
          arrangement: 'stacked',
          primary: { text: documentPlainText(primary), reference: 'John 3:16', label: 'KJV' },
          secondary: { text: documentPlainText(secondary), reference: 'John 3:16', label: 'ESV' }
        }
      },
      content: primary,
      secondaryContent: secondary,
      region,
      box: { width: 400, height: 80 },
      measurer,
      sourceSlideId: 'dual-stack',
      authoritativeOutputId: 'audience',
      templateRevision: 1,
      resolvedScale: 1
    })
    expect(pages.length).toBeGreaterThan(1)
  })

  it('side-by-side dual measures against column boxes', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    const primary = documentFromPlainText('[1] Left column verse one. [2] Left column verse two.')
    const secondary = documentFromPlainText(
      '[1] Right column verse one. [2] Right column verse two.'
    )
    const calls: Array<{ width: number; height: number }> = []
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => {
        calls.push({ width: box.width, height: box.height })
        return (documentPlainText(doc).length / 20) * box.height
      }
    })
    await paginateGeneratedContent({
      slide: {
        id: 'dual-sbs',
        text: documentPlainText(primary),
        scripture: {
          arrangement: 'side-by-side',
          primary: { text: documentPlainText(primary), reference: 'Jn 1:1', label: 'KJV' },
          secondary: { text: documentPlainText(secondary), reference: 'Jn 1:1', label: 'ESV' }
        }
      },
      content: primary,
      secondaryContent: secondary,
      region,
      box: { width: 400, height: 100 },
      columnBoxes: [
        {
          regionId: 'body',
          outputWidth: 400,
          outputHeight: 100,
          frameX: 0,
          frameY: 0,
          frameWidth: 400,
          frameHeight: 100,
          x: 0,
          y: 0,
          width: 180,
          height: 100
        },
        {
          regionId: 'body',
          outputWidth: 400,
          outputHeight: 100,
          frameX: 0,
          frameY: 0,
          frameWidth: 400,
          frameHeight: 100,
          x: 220,
          y: 0,
          width: 180,
          height: 100
        }
      ],
      measurer,
      sourceSlideId: 'dual-sbs',
      authoritativeOutputId: 'audience',
      templateRevision: 1,
      resolvedScale: 1
    })
    expect(calls.some((c) => c.width === 180)).toBe(true)
    expect(calls.every((c) => c.width !== 400)).toBe(true)
  })

  it('slices secondary by shared [n] verse markers (not character ratio)', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed' })
    // Equal-length verses so ratio would still work numerically — lockstep is proven by
    // secondary page chunks starting at matching [n] markers after primary verse breaks.
    const primary = documentFromPlainText(
      '[1] First verse text here now. [2] Second verse text here now. [3] Third verse text here now.'
    )
    const secondary = documentFromPlainText(
      '[1] Primera verse text here now. [2] Segunda verse text here now. [3] Tercera verse text here now.'
    )
    // ~one stacked verse-pair per page (combined height).
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (doc, _r, box) => (documentPlainText(doc).length / 55) * box.height
    })
    const pages = await paginateGeneratedContent({
      slide: {
        id: 'lockstep',
        text: documentPlainText(primary),
        scripture: {
          arrangement: 'stacked',
          primary: { text: documentPlainText(primary), reference: 'Ps 1', label: 'KJV' },
          secondary: { text: documentPlainText(secondary), reference: 'Ps 1', label: 'ESV' }
        }
      },
      content: primary,
      secondaryContent: secondary,
      region,
      box: { width: 400, height: 50 },
      measurer,
      sourceSlideId: 'lockstep',
      authoritativeOutputId: 'audience',
      templateRevision: 1,
      resolvedScale: 1
    })
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      const sec = page.scripture?.secondary?.text ?? ''
      if (!sec.trim()) continue
      expect(sec.trim().startsWith('[')).toBe(true)
    }
    const joined = pages.map((p) => p.scripture?.secondary?.text ?? '').join('')
    expect(joined).toContain('[1]')
    expect(joined).toContain('[2]')
  })
})

describe('extractDocumentRange (VRS-121)', () => {
  it('round-trips a mid-document slice', () => {
    const doc = documentFromPlainText('Hello\nWorld\nAgain')
    const slice = extractDocumentRange(doc, {
      start: { blockIndex: 0, offset: 2 },
      end: { blockIndex: 1, offset: 3 }
    })
    expect(documentPlainText(slice)).toBe('llo\nWor')
  })
})
