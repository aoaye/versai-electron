import { buildEditableCopyPayload } from '../../src/renderer/src/documents/slideDeckDocumentConvert'
import type { SlideInfo } from '../../src/shared/types'
import { LEGACY_FLAT_GROUP } from '../../src/shared/slideDocuments'

describe('buildEditableCopyPayload (refinement 69)', () => {
  it('preserves positioned elements and avoids duplicating text into a legacy flat group', () => {
    const deck: SlideInfo = {
      id: 'deck-1',
      title: 'Imported Deck',
      content: JSON.stringify({
        importType: 'odp',
        loop: false,
        slides: [
          {
            id: 'slide-1',
            text: 'Heading\nBody',
            layout: 'split-vertical',
            imagePath: 'C:/slide1.png',
            elements: [
              { type: 'text', x: 10, y: 10, w: 80, h: 15, text: 'Heading' },
              { type: 'text', x: 10, y: 30, w: 80, h: 40, text: 'Body' },
              { type: 'image', x: 60, y: 60, w: 30, h: 30, imagePath: 'C:/slide1.png' }
            ]
          }
        ]
      }),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z')
    }

    const result = buildEditableCopyPayload(deck)
    expect(result.flattenedOnly).toBe(false)
    expect(result.editableElementCount).toBe(3)

    const envelope = JSON.parse(result.payload) as {
      type: string
      loop: boolean
      slides: Array<{
        elements: Array<{ kind: string; groupId?: string; transform: { x: number; y: number } }>
      }>
    }
    expect(envelope.type).toBe('native')
    expect(envelope.loop).toBe(false)
    const elements = envelope.slides[0]!.elements
    expect(elements.some((e) => e.kind === 'image')).toBe(true)
    const textElements = elements.filter((e) => e.kind === 'richText')
    // migrateSlide creates a LEGACY_FLAT_GROUP element for s.text; setting s.text='' keeps it empty.
    const flatElement = textElements.find((e) => e.groupId === LEGACY_FLAT_GROUP)
    if (flatElement) {
      expect(JSON.stringify(flatElement)).not.toContain('Heading')
    }
    expect(textElements.length).toBeGreaterThanOrEqual(2)
  })

  it('flags image-only flattened slides honestly', () => {
    const deck: SlideInfo = {
      id: 'deck-2',
      title: 'Flattened Deck',
      content: JSON.stringify({
        importType: 'odp',
        slides: [
          {
            id: 'slide-1',
            text: '',
            layout: 'image-only',
            imagePath: 'C:/flat.png'
          }
        ]
      }),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z')
    }

    const result = buildEditableCopyPayload(deck)
    expect(result.flattenedOnly).toBe(true)
    expect(result.editableElementCount).toBe(0)
  })
})
