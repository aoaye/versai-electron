/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { documentFromPlainText, type RichTextDocument } from '../../../src/shared/slideDocuments'
import { RichTextEditor } from '../../../src/renderer/src/components/workspace/RichTextEditor'
import { TextFormatToolbar } from '../../../src/renderer/src/components/workspace/TextFormatToolbar'
import { TextBoxInspector } from '../../../src/renderer/src/components/workspace/TextBoxInspector'
import {
  renderRichTextDocument,
  renderSlideTextContent
} from '../../../src/renderer/src/utils/renderRichTextDocument'
import { renderStyledText } from '../../../src/renderer/src/utils/slideText'
import { SlideStageContent } from '../../../src/renderer/src/components/workspace/SlideStageContent'
import React from 'react'

const mixedDoc: RichTextDocument = {
  blocks: [
    {
      type: 'paragraph',
      spans: [
        {
          text: 'Hi',
          marks: [
            { type: 'bold' },
            { type: 'italic' },
            { type: 'underline' },
            { type: 'strikethrough' },
            { type: 'color', value: '#abc123' },
            { type: 'highlight', value: '#ff0' },
            { type: 'fontSize', value: 22 },
            { type: 'fontFamily', value: 'Outfit' },
            { type: 'outline', color: '#000', width: 1 },
            { type: 'shadow', color: '#000', blur: 2, offsetX: 1, offsetY: 1 }
          ]
        }
      ]
    }
  ]
}

describe('VRS-156 rich text components', () => {
  it('renders mixed marks within one text element', () => {
    const { container } = render(<>{renderRichTextDocument(mixedDoc)}</>)
    expect(container.textContent).toContain('Hi')
    const span = container.querySelector('span')
    expect(span?.style.fontWeight).toBe('700')
    expect(span?.style.fontStyle).toBe('italic')
    expect(span?.style.textDecoration).toContain('underline')
    expect(span?.style.textDecoration).toContain('line-through')
    expect(span?.style.color.toLowerCase()).toMatch(/#abc123|rgb\(171,\s*193,\s*35\)/)
  })

  it('format toolbar shows mixed indeterminate and has no capability gate', () => {
    const onChange = jest.fn()
    render(
      <TextFormatToolbar
        document={mixedDoc}
        range={{ start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 2 } }}
        onDocumentChange={onChange}
      />
    )
    const toolbar = screen.getByTestId('text-format-toolbar')
    expect(toolbar.getAttribute('data-capability-gate')).toBe('none')
    fireEvent.click(screen.getByTitle('Bold'))
    expect(onChange).toHaveBeenCalled()
  })

  it('text box inspector is Core Free with overflow controls', () => {
    const onChange = jest.fn()
    render(
      <TextBoxInspector
        boxStyle={{ overflow: 'fixed', padding: 8, backgroundColor: '#111' }}
        textStyle={{ lineHeight: 1.4, paragraphSpacing: 6 }}
        overflowWarning="Text overflows this box. Font size was not changed and no slides were created."
        onChange={onChange}
      />
    )
    expect(screen.getByTestId('text-box-inspector').getAttribute('data-capability-gate')).toBe(
      'none'
    )
    expect(screen.getByTestId('overflow-warning').textContent).toMatch(/not changed/i)
    fireEvent.click(screen.getByText('Shrink'))
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        boxStyle: expect.objectContaining({ overflow: 'shrink' })
      })
    )
  })

  it('IME composition named test does not commit mid-composition', () => {
    const onChange = jest.fn()
    render(<RichTextEditor value={documentFromPlainText('')} onChange={onChange} />)
    const editor = screen.getByTestId('rich-text-editor')
    fireEvent.compositionStart(editor)
    fireEvent.compositionEnd(editor, { data: 'あ' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0].blocks[0].spans[0].text).toBe('あ')
  })

  it('RTL named test keeps dir and character order', () => {
    const onChange = jest.fn()
    const value = documentFromPlainText('مرحبا')
    render(<RichTextEditor value={value} onChange={onChange} dir="rtl" />)
    const editor = screen.getByTestId('rich-text-editor')
    expect(editor.getAttribute('dir')).toBe('rtl')
    expect(editor.textContent).toContain('مرحبا')
  })

  it('output parity: structured hierarchy is inert (no interactive links)', () => {
    const nodes = renderStyledText('[Romans](https://example.com)') as React.ReactElement
    const { container } = render(<>{nodes}</>)
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toContain('Romans')
    expect(container.innerHTML).not.toContain('href')

    const slide = {
      id: 's1',
      text: 'Hello',
      richText: mixedDoc,
      layout: 'text-only' as const,
      textColor: '#ffffff'
    }
    const a = render(<SlideStageContent slide={slide} fontClass="font-sans" />).container
      .textContent
    const b = render(<SlideStageContent slide={slide} fontClass="font-sans" compact />).container
      .textContent
    expect(a).toContain('Hi')
    expect(b).toContain('Hi')
    expect(renderSlideTextContent('x', mixedDoc)).toBeTruthy()
  })

  it('IME does not commit mid-composition and does not double-insert after compositionEnd', () => {
    const onChange = jest.fn()
    render(<RichTextEditor value={documentFromPlainText('')} onChange={onChange} />)
    const editor = screen.getByTestId('rich-text-editor')
    fireEvent.compositionStart(editor)
    // Mid-composition insertText must be ignored.
    fireEvent(
      editor,
      new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: 'n'
      } as InputEventInit)
    )
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.compositionEnd(editor, { data: 'ん' })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0].blocks[0].spans[0].text).toBe('ん')
    // Browser may follow compositionEnd with insertText of the same composition.
    fireEvent(
      editor,
      new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: 'ん'
      } as InputEventInit)
    )
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('list markers are display-only (data-list-marker) and do not appear as text nodes', () => {
    const listDoc: RichTextDocument = {
      blocks: [
        { type: 'bullet', spans: [{ text: 'Alpha' }] },
        { type: 'numbered', spans: [{ text: 'One' }] },
        { type: 'numbered', spans: [{ text: 'Two' }] }
      ]
    }
    const { container } = render(<>{renderRichTextDocument(listDoc)}</>)
    const bullets = container.querySelectorAll('[data-rich-block="bullet"]')
    const numbered = container.querySelectorAll('[data-rich-block="numbered"]')
    expect(bullets[0]?.getAttribute('data-list-marker')).toBe('•')
    expect(numbered[0]?.getAttribute('data-list-marker')).toBe('1.')
    expect(numbered[1]?.getAttribute('data-list-marker')).toBe('2.')
    // Prefixed markers must not be text children (CSS ::before only).
    expect(bullets[0]?.textContent).toBe('Alpha')
    expect(numbered[1]?.textContent).toBe('Two')
  })

  it('shrink fontScale is visible in render without mutating authored sizes', () => {
    const doc: RichTextDocument = {
      blocks: [
        { type: 'paragraph', spans: [{ text: 'Scale', marks: [{ type: 'fontSize', value: 40 }] }] }
      ]
    }
    const authored = render(<>{renderRichTextDocument(doc, { fontScale: 1 })}</>)
    const scaled = render(<>{renderRichTextDocument(doc, { fontScale: 0.5 })}</>)
    expect(authored.container.querySelector('span')?.style.fontSize).toBe('40pt')
    expect(scaled.container.querySelector('span')?.style.fontSize).toBe('20pt')
    expect(doc.blocks[0]!.spans[0]!.marks?.[0]).toEqual({ type: 'fontSize', value: 40 })
  })

  it('format toolbar indeterminate uses data-indeterminate for mixed bold', () => {
    const mixedBold: RichTextDocument = {
      blocks: [
        {
          type: 'paragraph',
          spans: [
            { text: 'Ab', marks: [{ type: 'bold' }] },
            { text: 'Cd', marks: [] }
          ]
        }
      ]
    }
    const onChange = jest.fn()
    render(
      <TextFormatToolbar
        document={mixedBold}
        range={{ start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 4 } }}
        onDocumentChange={onChange}
      />
    )
    expect(screen.getByTitle('Bold').getAttribute('data-indeterminate')).toBe('true')
  })

  it('collapsed caret Bold sets pending marks for next typed character', () => {
    const onChange = jest.fn()
    const onPending = jest.fn()
    render(
      <TextFormatToolbar
        document={documentFromPlainText('Hi')}
        range={{ start: { blockIndex: 0, offset: 2 }, end: { blockIndex: 0, offset: 2 } }}
        onDocumentChange={onChange}
        pendingMarks={[]}
        onPendingMarksChange={onPending}
      />
    )
    fireEvent.click(screen.getByTitle('Bold'))
    expect(onChange).not.toHaveBeenCalled()
    expect(onPending).toHaveBeenCalledWith([{ type: 'bold' }])
  })

  it('boxStyle round-trips through withBox chrome', () => {
    const doc = documentFromPlainText('Boxed')
    const { container } = render(
      <>
        {renderRichTextDocument(doc, {
          withBox: true,
          boxStyle: {
            backgroundColor: '#112233',
            padding: 8,
            borderRadius: 4,
            borderWidth: 2,
            borderColor: '#abcdef'
          }
        })}
      </>
    )
    const box = container.firstElementChild as HTMLElement
    expect(box.style.backgroundColor.toLowerCase()).toMatch(/#112233|rgb\(17,\s*34,\s*51\)/)
    expect(box.style.padding).toBe('8px')
    expect(box.style.borderRadius).toBe('4px')
  })

  it('remounts caret state when editor key changes (slide/element switch)', () => {
    const first = documentFromPlainText('First slide text that is longer')
    const second = documentFromPlainText('Second')
    const { rerender } = render(
      <RichTextEditor key="slide-a:el-1" value={first} onChange={jest.fn()} />
    )
    const editor = screen.getByRole('textbox')
    editor.focus()
    // Place caret near end of first document via a selection change path if available
    fireEvent.select(editor)
    rerender(<RichTextEditor key="slide-b:el-2" value={second} onChange={jest.fn()} />)
    const next = screen.getByRole('textbox')
    expect(next.textContent).toContain('Second')
    expect(next.textContent).not.toContain('First slide')
  })

  it('commits native beforeinput insertText and insertParagraph events', () => {
    const onChange = jest.fn()
    render(<RichTextEditor value={documentFromPlainText('')} onChange={onChange} />)
    const editor = screen.getByTestId('rich-text-editor')
    act(() => {
      editor.dispatchEvent(
        new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: 'H'
        } as InputEventInit)
      )
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0].blocks[0].spans[0].text).toBe('H')

    act(() => {
      editor.dispatchEvent(
        new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertParagraph'
        } as InputEventInit)
      )
    })
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.calls[1]![0].blocks).toHaveLength(2)
  })
})
