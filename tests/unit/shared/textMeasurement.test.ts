import { createBlankDisplayTemplate } from '../../../src/shared/displayTemplates/library'
import {
  resolveAvailableBox,
  resolveColumnAvailableBox
} from '../../../src/shared/displayTemplates/availableBox'
import type {
  DisplayTemplate,
  DisplayTemplateRegion
} from '../../../src/shared/displayTemplates/types'
import { documentFromPlainText } from '../../../src/shared/slideDocuments'
import type { RichTextDocument } from '../../../src/shared/slideDocuments/types'
import {
  computeMinResolvedScale,
  createFakeTextMeasurer,
  effectiveSpanSizesPt,
  fitGeneratedSlideGroup,
  fitOrDetectOverflow
} from '../../../src/shared/textMeasurement'

function autoFitRegion(overrides: Partial<DisplayTemplateRegion> = {}): DisplayTemplateRegion {
  const base = createBlankDisplayTemplate('fit').regions[0]!
  return {
    ...base,
    sizeMode: 'auto-fit',
    preferredSizePt: 48,
    minSizePt: 12,
    fitPriority: 'minimize-pages',
    ...overrides
  }
}

function mixedSizeDoc(): RichTextDocument {
  return {
    blocks: [
      {
        type: 'paragraph',
        spans: [
          { text: 'Big ', marks: [{ type: 'fontSize', value: 48 }] },
          { text: 'small', marks: [{ type: 'fontSize', value: 24 }] }
        ]
      }
    ]
  }
}

describe('textMeasurement (VRS-120)', () => {
  it('detects overflow at fixed size when content exceeds the region', async () => {
    const region = autoFitRegion({ sizeMode: 'fixed', preferredSizePt: 48, minSizePt: 12 })
    const content = documentFromPlainText('Overflowing line of text that will not fit')
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (_c, _r, _b, scale) => 400 * scale
    })
    const result = await fitOrDetectOverflow({
      content,
      region,
      box: { width: 200, height: 50 },
      measurer
    })
    expect(result.fits).toBe(false)
    expect(result.resolvedScale).toBe(1)
    expect(result.overflowPosition).toBeDefined()
    expect(result.sizeMode).toBe('fixed')
  })

  it('auto-fit floors at min across spans and reports overflow below the floor', async () => {
    const region = autoFitRegion({
      preferredSizePt: 48,
      minSizePt: 24,
      fitPriority: 'minimize-pages'
    })
    // Floor = 24/48 = 0.5. Force height that only fits below the floor.
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (_c, _r, box, scale) => {
        // Fits only when scale <= 0.25 (below min floor 0.5)
        return scale <= 0.25 ? box.height : box.height * 2
      }
    })
    const result = await fitOrDetectOverflow({
      content: documentFromPlainText('Tall content'),
      region,
      box: { width: 300, height: 100 },
      measurer
    })
    expect(computeMinResolvedScale(documentFromPlainText('x'), region)).toBeCloseTo(0.5, 5)
    expect(result.resolvedScale).toBeCloseTo(0.5, 2)
    expect(result.fits).toBe(false)
  })

  it('mixed 48pt/24pt at 0.75 resolves to effective 36pt/18pt (proportional, not flattened)', () => {
    const doc = mixedSizeDoc()
    const sizes = effectiveSpanSizesPt(doc, 48, 0.75)
    expect(sizes).toEqual([36, 18])
  })

  it('auto-fit applies proportional scale without flattening mixed sizes', async () => {
    const region = autoFitRegion({
      preferredSizePt: 48,
      minSizePt: 12,
      fitPriority: 'minimize-pages'
    })
    const doc = mixedSizeDoc()
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (_c, _r, box, scale) => (scale <= 0.75 ? box.height : box.height * 2)
    })
    const result = await fitOrDetectOverflow({
      content: doc,
      region,
      box: { width: 400, height: 200 },
      measurer
    })
    expect(result.resolvedScale).toBeCloseTo(0.75, 2)
    const sizes = effectiveSpanSizesPt(doc, region.preferredSizePt, result.resolvedScale)
    expect(sizes[0]).toBeCloseTo(36, 0)
    expect(sizes[1]).toBeCloseTo(18, 0)
  })

  it('one resolved scale for a source group with multiple contents', async () => {
    const region = autoFitRegion({ fitPriority: 'minimize-pages', minSizePt: 12 })
    const short = documentFromPlainText('Short')
    const long = documentFromPlainText('Much longer content that needs more shrink')
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (content, _r, box, scale) => {
        const plain = content.blocks.map((b) => b.spans.map((s) => s.text).join('')).join('')
        const base = plain.length > 10 ? 300 : 80
        return base * scale <= box.height ? box.height * 0.5 : base * scale
      }
    })
    const result = await fitOrDetectOverflow({
      content: [short, long],
      region,
      box: { width: 200, height: 100 },
      measurer,
      sourceGroupId: 'group-1'
    })
    expect(result.sourceGroupId).toBe('group-1')

    const slides = await fitGeneratedSlideGroup(
      [
        { id: 'a', text: 'Short' },
        { id: 'b', text: 'Much longer content that needs more shrink' }
      ],
      {
        region,
        box: { width: 200, height: 100 },
        measurer,
        sourceGroupId: 'group-1'
      }
    )
    expect(slides[0]!.resolvedFontScale).toBe(slides[1]!.resolvedFontScale)
    expect(slides[0]!.fitSourceGroupId).toBe('group-1')
    expect(slides[1]!.fitSourceGroupId).toBe('group-1')
    expect(slides[0]!.resolvedFontScale).toBeCloseTo(result.resolvedScale, 5)
  })

  it('attaches fitOverflowPosition only to slides whose content overflows', async () => {
    const region = autoFitRegion({
      sizeMode: 'fixed',
      preferredSizePt: 48,
      minSizePt: 12
    })
    const measurer = createFakeTextMeasurer({
      measureHeightPx: (content, _r, box) => {
        const plain = content.blocks.map((b) => b.spans.map((s) => s.text).join('')).join('')
        return plain.length > 10 ? box.height * 2 : box.height * 0.5
      }
    })
    const slides = await fitGeneratedSlideGroup(
      [
        { id: 'short', text: 'Short' },
        { id: 'long', text: 'Much longer content that overflows the box' }
      ],
      {
        region,
        box: { width: 200, height: 100 },
        measurer,
        sourceGroupId: 'group-overflow'
      }
    )
    expect(slides[0]!.fitOverflows).toBe(false)
    expect(slides[0]!.fitOverflowPosition).toBeUndefined()
    expect(slides[1]!.fitOverflows).toBe(true)
    expect(slides[1]!.fitOverflowPosition).toBeDefined()
    expect(slides[0]!.resolvedFontScale).toBe(slides[1]!.resolvedFontScale)
  })
})

describe('resolveColumnAvailableBox', () => {
  it('subtracts safe area / region / border / padding then halves width for two columns', () => {
    const template = createBlankDisplayTemplate('cols')
    const body = template.regions[0]!
    const withChrome: DisplayTemplate = {
      ...template,
      safeArea: { top: 5, right: 5, bottom: 5, left: 5 },
      regions: [
        {
          ...body,
          x: 10,
          y: 10,
          w: 80,
          h: 80,
          padding: { top: 5, right: 5, bottom: 5, left: 5 },
          boxStyle: { borderWidth: 2 }
        }
      ]
    }
    const box = resolveAvailableBox({
      template: withChrome,
      regionId: body.id,
      outputWidth: 1920,
      outputHeight: 1080,
      fitMode: 'none'
    })
    expect(box).not.toBeNull()
    const left = resolveColumnAvailableBox(box!, 0, 2, 16)
    const right = resolveColumnAvailableBox(box!, 1, 2, 16)
    expect(left.width).toBeCloseTo((box!.width - 16) / 2, 5)
    expect(right.width).toBeCloseTo(left.width, 5)
    expect(left.x).toBeCloseTo(box!.x, 5)
    expect(right.x).toBeCloseTo(box!.x + left.width + 16, 5)
    expect(left.height).toBe(box!.height)
    expect(right.height).toBe(box!.height)
  })
})
