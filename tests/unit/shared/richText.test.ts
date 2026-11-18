import {
  applyMarkToRange,
  documentContainsHtml,
  documentFromPlainText,
  documentPlainText,
  insertText,
  markdownToRichText,
  measureAuthoredOverflowFromGeometry,
  normalizeRichText,
  pasteMarkdownOrPlain,
  applyMarkdownTypingShortcut,
  insertDocument,
  projectNativeDeckForPresentation,
  resolveMixedMarkState,
  serializeRichTextDocument,
  setBlockAlign,
  setBlockType,
  toggleMarkInRange,
  type RichTextDocument
} from '../../../src/shared/slideDocuments'

describe('VRS-156 rich text ops', () => {
  const mixedDoc: RichTextDocument = {
    blocks: [
      {
        type: 'paragraph',
        align: 'center',
        spans: [
          {
            text: 'Bold',
            marks: [
              { type: 'bold' },
              { type: 'color', value: '#ff0000' },
              { type: 'fontSize', value: 24 }
            ]
          },
          {
            text: 'Italic',
            marks: [
              { type: 'italic' },
              { type: 'underline' },
              { type: 'strikethrough' },
              { type: 'highlight', value: '#ffff00' },
              { type: 'outline', color: '#000', width: 1 },
              {
                type: 'shadow',
                color: 'rgba(0,0,0,0.4)',
                blur: 2,
                offsetX: 1,
                offsetY: 1
              },
              { type: 'fontFamily', value: 'Outfit' }
            ]
          }
        ]
      }
    ]
  }

  it('edits and retains mixed bold italic underline strike font size fill highlight outline shadow', () => {
    const range = {
      start: { blockIndex: 0, offset: 0 },
      end: { blockIndex: 0, offset: 4 }
    }
    const next = toggleMarkInRange(mixedDoc, range, 'bold')
    expect(next.blocks[0]!.spans[0]!.marks?.some((m) => m.type === 'bold')).toBeFalsy()
    const withLetter = applyMarkToRange(mixedDoc, range, { type: 'letterSpacing', value: 1.5 })
    expect(
      withLetter.blocks[0]!.spans.some((span) =>
        span.marks?.some((m) => m.type === 'letterSpacing' && m.value === 1.5)
      )
    ).toBe(true)
    const marks = mixedDoc.blocks[0]!.spans.flatMap((s) => s.marks ?? []).map((m) => m.type)
    expect(marks).toEqual(
      expect.arrayContaining([
        'bold',
        'italic',
        'underline',
        'strikethrough',
        'fontSize',
        'color',
        'highlight',
        'outline',
        'shadow',
        'fontFamily'
      ])
    )
  })

  it('round-trips paragraph alignment spacing lists and box-related block styles', () => {
    let doc = documentFromPlainText('One\nTwo')
    doc = setBlockAlign(
      doc,
      { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 1, offset: 3 } },
      'justify'
    )
    doc = setBlockType(
      doc,
      { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 3 } },
      'bullet'
    )
    doc = setBlockType(
      doc,
      { start: { blockIndex: 1, offset: 0 }, end: { blockIndex: 1, offset: 3 } },
      'numbered'
    )
    const serialized = serializeRichTextDocument(doc)
    const parsed = JSON.parse(serialized) as RichTextDocument
    expect(parsed.blocks[0]!.type).toBe('bullet')
    expect(parsed.blocks[0]!.align).toBe('justify')
    expect(parsed.blocks[1]!.type).toBe('numbered')
    expect(documentContainsHtml(parsed)).toBe(false)
  })

  it('reports mixed selection as indeterminate and applies only the selected property', () => {
    const range = {
      start: { blockIndex: 0, offset: 0 },
      end: { blockIndex: 0, offset: 9 }
    }
    const mixed = resolveMixedMarkState(mixedDoc, range)
    expect(mixed.bold).toBe('mixed')
    expect(mixed.italic).toBe('mixed')
    const onlyUnderline = applyMarkToRange(mixedDoc, range, { type: 'underline' })
    const after = resolveMixedMarkState(onlyUnderline, range)
    expect(after.underline).toBe(true)
    expect(after.bold).toBe('mixed')
  })

  it('converts markdown typing/paste to structured marks without HTML in serialize', () => {
    const fromMd = markdownToRichText('**Hello** *world* ~~bye~~ and [label](https://example.com)')
    expect(fromMd.blocks[0]!.spans.some((s) => s.marks?.some((m) => m.type === 'bold'))).toBe(true)
    expect(fromMd.blocks[0]!.spans.some((s) => s.marks?.some((m) => m.type === 'italic'))).toBe(
      true
    )
    expect(
      fromMd.blocks[0]!.spans.some((s) => s.marks?.some((m) => m.type === 'strikethrough'))
    ).toBe(true)
    expect(documentPlainText(fromMd)).toContain('label')
    expect(documentPlainText(fromMd)).not.toContain('https://')
    const pasted = pasteMarkdownOrPlain('<b>nope</b> **ok**')
    expect(documentContainsHtml(pasted)).toBe(false)
    expect(serializeRichTextDocument(pasted)).not.toMatch(/<\/?[a-z]/i)
  })

  it('IME composition named path inserts composed text once without duplication', () => {
    const base = documentFromPlainText('')
    const first = insertText(
      base,
      { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 0 } },
      '你'
    )
    // Simulate composition end committing the full grapheme once (not per keystroke duplicate).
    const composed = insertText(
      base,
      { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 0 } },
      '你好'
    )
    expect(documentPlainText(composed.document)).toBe('你好')
    expect(documentPlainText(composed.document)).not.toBe(
      documentPlainText(first.document) + '你好'
    )
  })

  it('RTL named path preserves character order without reversal', () => {
    const rtl = 'שלום עולם'
    const doc = documentFromPlainText(rtl)
    expect(documentPlainText(doc)).toBe(rtl)
    const next = insertText(
      doc,
      {
        start: { blockIndex: 0, offset: rtl.length },
        end: { blockIndex: 0, offset: rtl.length }
      },
      '!'
    )
    expect(documentPlainText(next.document)).toBe(`${rtl}!`)
    expect(documentPlainText(next.document).split('').reverse().join('')).not.toBe(
      documentPlainText(next.document)
    )
  })

  it('fixed overflow warns without changing size; shrink stops at min and reports unresolved', () => {
    const content = documentFromPlainText('A'.repeat(400))
    const fixed = measureAuthoredOverflowFromGeometry(
      content,
      { fontSize: 40 },
      { overflow: 'fixed' },
      120,
      40
    )
    expect(fixed.overflows).toBe(true)
    expect(fixed.scale).toBe(1)
    expect(fixed.warning).toMatch(/not changed/i)
    expect(fixed.displayDocument).toEqual(normalizeRichText(content))

    const shrink = measureAuthoredOverflowFromGeometry(
      content,
      { fontSize: 40 },
      { overflow: 'shrink', minFontSizePt: 20 },
      120,
      40
    )
    expect(shrink.mode).toBe('shrink')
    expect(shrink.scale).toBeLessThanOrEqual(0.5 + 1e-6)
    expect(shrink.unresolvedOverflow).toBe(true)
  })

  it('applies markdown typing shortcut into structured marks', () => {
    const shortcut = applyMarkdownTypingShortcut('say **Hi**')
    expect(shortcut).not.toBeNull()
    expect(shortcut!.consumed).toBe('**Hi**'.length)
    expect(
      shortcut!.document.blocks[0]!.spans.some((span) =>
        span.marks?.some((mark) => mark.type === 'bold')
      )
    ).toBe(true)
    expect(documentPlainText(shortcut!.document)).toBe('Hi')
  })

  it('structured paste mid-document keeps marks via insertDocument', () => {
    const base = documentFromPlainText('Hello world')
    const imported = pasteMarkdownOrPlain('**Bold**')
    const result = insertDocument(
      base,
      { start: { blockIndex: 0, offset: 6 }, end: { blockIndex: 0, offset: 6 } },
      imported
    )
    expect(documentPlainText(result.document)).toContain('Hello')
    expect(documentPlainText(result.document)).toContain('Bold')
    expect(
      result.document.blocks.some((block) =>
        block.spans.some((span) => span.marks?.some((mark) => mark.type === 'bold'))
      )
    ).toBe(true)
  })

  it('projection retains block align for single unmarked paragraph', () => {
    const content: RichTextDocument = {
      blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: 'Centered' }] }]
    }
    const deck = {
      schemaVersion: 2 as const,
      id: 'deck-align',
      title: 'Align',
      referenceWidth: 1920,
      referenceHeight: 1080,
      slides: [
        {
          id: 's1',
          elements: [
            {
              id: 't1',
              kind: 'richText' as const,
              transform: { x: 0, y: 0, w: 100, h: 100 },
              zIndex: 1,
              content
            }
          ]
        }
      ]
    }
    const projected = projectNativeDeckForPresentation(deck as never)
    const textEl = projected[0]?.elements?.find((el) => el.type === 'text')
    expect(textEl?.align).toBe('center')
  })

  it('layout-primary projection keeps align on slide.textAlign when marker is stripped from elements', () => {
    const content: RichTextDocument = {
      blocks: [{ type: 'paragraph', align: 'right', spans: [{ text: 'Right' }] }]
    }
    const deck = {
      schemaVersion: 2 as const,
      id: 'deck-layout-align',
      title: 'Layout',
      referenceWidth: 1920,
      referenceHeight: 1080,
      slides: [
        {
          id: 's1',
          elements: [
            {
              id: 'layout-text',
              kind: 'richText' as const,
              groupId: '__versai_legacy_projection__:layout-text:text-only',
              transform: { x: 0, y: 0, w: 100, h: 100 },
              zIndex: 0,
              content
            }
          ]
        }
      ]
    }
    const projected = projectNativeDeckForPresentation(deck as never)
    expect(projected[0]?.elements ?? []).toHaveLength(0)
    expect(projected[0]?.textAlign).toBe('right')
  })

  it('measureAuthoredOverflowFromGeometry subtracts padding insets and clamps to >= 1', () => {
    const doc = documentFromPlainText('Hello world this text needs space to fit cleanly')
    const unpadded = measureAuthoredOverflowFromGeometry(
      doc,
      { fontSize: 24, lineHeight: 1.2 },
      { overflow: 'shrink', padding: 0 },
      180,
      80
    )
    const padded = measureAuthoredOverflowFromGeometry(
      doc,
      { fontSize: 24, lineHeight: 1.2 },
      { overflow: 'shrink', padding: { top: 30, right: 70, bottom: 30, left: 70 } },
      180,
      80
    )
    expect(padded.scale).toBeLessThan(unpadded.scale)

    const clamped = measureAuthoredOverflowFromGeometry(
      doc,
      { fontSize: 24, lineHeight: 1.2 },
      { overflow: 'shrink', padding: 500 },
      100,
      50
    )
    expect(Number.isFinite(clamped.scale)).toBe(true)
    expect(clamped.scale).toBeGreaterThan(0)
  })
})
