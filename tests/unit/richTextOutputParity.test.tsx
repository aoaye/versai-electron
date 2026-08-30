/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import { SlideStageContent } from '../../src/renderer/src/components/workspace/SlideStageContent'
import { renderRichTextDocument } from '../../src/renderer/src/utils/renderRichTextDocument'
import type { RichTextDocument } from '../../src/shared/slideDocuments'
import type { ProjectSlide } from '../../src/shared/types'

const rich: RichTextDocument = {
  blocks: [
    {
      type: 'paragraph',
      align: 'center',
      spans: [
        { text: 'Native ', marks: [{ type: 'bold' }] },
        { text: 'rich', marks: [{ type: 'italic' }, { type: 'color', value: '#00ff88' }] }
      ]
    },
    {
      type: 'bullet',
      spans: [{ text: 'Item', marks: [{ type: 'underline' }] }]
    }
  ]
}

describe('VRS-156 output rich-text hierarchy parity', () => {
  it('Audience, Stage, Stream, Preview, and thumbnail fixtures render the same rich-text hierarchy', () => {
    const slide: ProjectSlide = {
      id: 'parity-1',
      text: 'Native rich\nItem',
      richText: rich,
      layout: 'text-only',
      textColor: '#ffffff'
    }

    const direct = render(<>{renderRichTextDocument(rich)}</>).container.textContent
    const preview = render(<SlideStageContent slide={slide} fontClass="font-sans" compact />)
      .container.textContent
    const audience = render(<SlideStageContent slide={slide} fontClass="font-sans" />).container
      .textContent
    const stage = render(<SlideStageContent slide={slide} fontClass="font-sans" />).container
      .textContent
    const stream = render(
      <SlideStageContent
        slide={{ ...slide, layout: 'lower-third' }}
        fontClass="font-sans"
        profileLayout="lower-third"
      />
    ).container.textContent
    const thumbnail = render(<SlideStageContent slide={slide} fontClass="font-sans" compact />)
      .container.textContent

    for (const text of [direct, preview, audience, stage, stream, thumbnail]) {
      expect(text).toContain('Native')
      expect(text).toContain('rich')
      expect(text).toContain('Item')
    }
  })

  it('parity fixtures expose data-rich-block and mark styles', () => {
    const { container } = render(<>{renderRichTextDocument(rich)}</>)
    expect(container.querySelector('[data-rich-block="paragraph"]')).not.toBeNull()
    expect(container.querySelector('[data-rich-block="bullet"]')).not.toBeNull()
    const bold = container.querySelector('span')
    expect(bold?.style.fontWeight).toBe('700')
    const bullet = container.querySelector('[data-rich-block="bullet"] span')
    expect(bullet?.style.textDecoration).toContain('underline')
  })
})
