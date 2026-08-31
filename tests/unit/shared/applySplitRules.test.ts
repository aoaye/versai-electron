import {
  applySplitRules,
  effectiveSplitRules,
  normalizeSplitRuleValue
} from '../../../src/shared/textMeasurement/applySplitRules'
import {
  documentFromPlainText,
  documentPlainText,
  applyMarkToRange
} from '../../../src/shared/slideDocuments'
import type { RichTextDocument } from '../../../src/shared/slideDocuments/types'
import { segmentGraphemes } from '../../../src/shared/textSegmenter'

describe('applySplitRules (VRS-124)', () => {
  it('is identity for empty, missing, and invalid rules', () => {
    const doc = documentFromPlainText('Line one\nLine two')
    expect(applySplitRules(doc, undefined).map(documentPlainText)).toEqual(['Line one\nLine two'])
    expect(applySplitRules(doc, null).map(documentPlainText)).toEqual(['Line one\nLine two'])
    expect(applySplitRules(doc, {}).map(documentPlainText)).toEqual(['Line one\nLine two'])
    expect(applySplitRules(doc, { maxLines: 0, linesPerSlide: -2 }).map(documentPlainText)).toEqual(
      ['Line one\nLine two']
    )
    expect(normalizeSplitRuleValue(0)).toBeUndefined()
    expect(normalizeSplitRuleValue(2.9)).toBe(2)
    expect(effectiveSplitRules({ maxWords: 0 })).toBeNull()
  })

  it('chunks by linesPerSlide: 2', () => {
    const text = 'Line one\nLine two\nLine three\nLine four'
    const chunks = applySplitRules(text, { linesPerSlide: 2 }, { lineMode: 'newline' })
    expect(chunks.map(documentPlainText)).toEqual(['Line one\nLine two', 'Line three\nLine four'])
  })

  it('maxLines forces earlier splits than linesPerSlide', () => {
    const text = 'A\nB\nC\nD'
    const chunks = applySplitRules(text, { linesPerSlide: 4, maxLines: 2 }, { lineMode: 'newline' })
    expect(chunks.map(documentPlainText)).toEqual(['A\nB', 'C\nD'])
  })

  it('honours maxWords and maxCharacters (AND of caps)', () => {
    const text = 'one two three four five six'
    expect(applySplitRules(text, { maxWords: 3 }).map((d) => documentPlainText(d).trim())).toEqual([
      'one two three',
      'four five six'
    ])

    // Character budget prefers word boundaries; each token fits under the cap.
    expect(
      applySplitRules('aa bb cc dd', { maxCharacters: 5 }).map((d) => documentPlainText(d).trim())
    ).toEqual(['aa bb', 'cc dd'])
  })

  it('preserves bold/highlight/outline marks across a split', () => {
    let doc: RichTextDocument = documentFromPlainText('alpha beta gamma delta')
    doc = applyMarkToRange(
      doc,
      { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 5 } },
      { type: 'bold' }
    )
    doc = applyMarkToRange(
      doc,
      { start: { blockIndex: 0, offset: 6 }, end: { blockIndex: 0, offset: 10 } },
      { type: 'highlight', value: '#ff0' }
    )
    doc = applyMarkToRange(
      doc,
      { start: { blockIndex: 0, offset: 11 }, end: { blockIndex: 0, offset: 16 } },
      { type: 'outline', width: 1, color: '#000' }
    )

    const chunks = applySplitRules(doc, { maxWords: 2 })
    expect(chunks).toHaveLength(2)
    expect(documentPlainText(chunks[0]!)).toBe('alpha beta')
    expect(documentPlainText(chunks[1]!)).toBe('gamma delta')

    const firstSpans = chunks[0]!.blocks[0]!.spans
    expect(firstSpans.some((s) => s.marks?.some((m) => m.type === 'bold'))).toBe(true)
    expect(firstSpans.some((s) => s.marks?.some((m) => m.type === 'highlight'))).toBe(true)

    const secondSpans = chunks[1]!.blocks[0]!.spans
    expect(secondSpans.some((s) => s.marks?.some((m) => m.type === 'outline'))).toBe(true)
  })

  it('never splits inside an emoji / ZWJ grapheme cluster', () => {
    const family = '👨‍👩‍👧‍👦'
    const text = `${family}${family}${family}${family}`
    const chunks = applySplitRules(text, { maxCharacters: 2 })
    const graphemeCounts = chunks.map((c) => segmentGraphemes(documentPlainText(c)).length)
    expect(graphemeCounts.every((n) => n <= 2)).toBe(true)
    expect(graphemeCounts.reduce((a, b) => a + b, 0)).toBe(4)
    for (const chunk of chunks) {
      const plain = documentPlainText(chunk)
      expect(
        segmentGraphemes(plain)
          .map((g) => g.segment)
          .join('')
      ).toBe(plain)
    }
  })

  it('never splits combining-character graphemes mid-cluster', () => {
    // e + combining acute = one grapheme (NFC would be é; keep NFD for the fixture).
    const acuteE = 'e\u0301'
    const text = `${acuteE} ${acuteE} ${acuteE} ${acuteE}`
    const chunks = applySplitRules(text, { maxCharacters: 2 }, { lineMode: 'newline' })
    expect(chunks.length).toBeGreaterThan(1)

    for (const chunk of chunks) {
      const plain = documentPlainText(chunk)
      // Grapheme round-trip: segmenter reassembly equals the chunk text.
      expect(
        segmentGraphemes(plain)
          .map((g) => g.segment)
          .join('')
      ).toBe(plain)
      // No orphan combining mark as a leading or standalone unit.
      expect(plain.startsWith('\u0301')).toBe(false)
      for (const g of segmentGraphemes(plain)) {
        if (g.segment.includes('\u0301')) {
          expect(g.segment.length).toBeGreaterThan(1)
          expect(g.segment.startsWith('\u0301')).toBe(false)
        }
      }
    }

    // Adjacent NFD clusters without spaces still must not mid-chop a cluster.
    const packed = acuteE.repeat(4)
    const packedChunks = applySplitRules(packed, { maxCharacters: 2 })
    for (const chunk of packedChunks) {
      const plain = documentPlainText(chunk)
      expect(
        segmentGraphemes(plain)
          .map((g) => g.segment)
          .join('')
      ).toBe(plain)
      expect(plain).not.toMatch(/^\u0301/)
    }
  })

  it('handles an RTL sample without mid-grapheme cuts', () => {
    const text = 'שלום עולם יפה מאוד היום'
    const chunks = applySplitRules(text, { maxWords: 2 })
    expect(chunks.length).toBeGreaterThan(1)
    const rejoined = chunks.map(documentPlainText).join(' ').replace(/\s+/g, ' ').trim()
    expect(rejoined).toBe(text)
  })

  it('leaves a pathological long token intact when it exceeds maxCharacters', () => {
    const token = 'x'.repeat(40)
    const chunks = applySplitRules(token, { maxCharacters: 10 })
    // No mid-token chop: the oversized token stays one chunk for measurement pagination.
    expect(chunks.map(documentPlainText)).toEqual([token])
  })

  it('returns no chunks for whitespace-only content when rules are set', () => {
    expect(applySplitRules('   \n  ', { maxLines: 1 })).toEqual([])
  })
})
