import type { BoxStyle, RichTextDocument, TextMark, TextStyle } from '../types'
import { getMarkOfType, hasMarkType, markKey } from './marks'
import { blockPlainText, isCollapsed, normalizeRange, type DocumentRange } from './positions'
import { marksAtPosition } from './ops'

export type TriState = true | false | 'mixed'

export interface MixedMarkState {
  bold: TriState
  italic: TriState
  underline: TriState
  strikethrough: TriState
  superscript: TriState
  subscript: TriState
  color: string | 'mixed' | null
  highlight: string | 'mixed' | null
  fontSize: number | 'mixed' | null
  fontFamily: string | 'mixed' | null
  letterSpacing: number | 'mixed' | null
  outline: TextMark | 'mixed' | null
  shadow: TextMark | 'mixed' | null
  blockType: 'paragraph' | 'bullet' | 'numbered' | 'mixed'
  align: 'left' | 'center' | 'right' | 'justify' | 'mixed' | null
}

function collectMarksInRange(doc: RichTextDocument, range: DocumentRange): TextMark[][] {
  const normalized = normalizeRange(doc, range)
  if (isCollapsed(normalized)) {
    return [marksAtPosition(doc, normalized.start)]
  }
  const samples: TextMark[][] = []
  for (let i = normalized.start.blockIndex; i <= normalized.end.blockIndex; i++) {
    const block = doc.blocks[i]
    if (!block) continue
    const startOffset = i === normalized.start.blockIndex ? normalized.start.offset : 0
    const endOffset =
      i === normalized.end.blockIndex ? normalized.end.offset : blockPlainText(block).length
    let offset = 0
    for (const span of block.spans) {
      const spanEnd = offset + span.text.length
      const overlapStart = Math.max(offset, startOffset)
      const overlapEnd = Math.min(spanEnd, endOffset)
      if (overlapStart < overlapEnd) {
        samples.push(span.marks ? [...span.marks] : [])
      }
      offset = spanEnd
    }
  }
  return samples.length > 0 ? samples : [[]]
}

function booleanTri(samples: TextMark[][], type: TextMark['type']): TriState {
  const flags = samples.map((marks) => hasMarkType(marks, type))
  const first = flags[0]
  if (flags.every((flag) => flag === first)) return first ? true : false
  return 'mixed'
}

function valueTri<T>(
  samples: TextMark[][],
  type: TextMark['type'],
  read: (mark: TextMark) => T
): T | 'mixed' | null {
  const values = samples.map((marks) => {
    const mark = getMarkOfType(marks, type)
    return mark ? read(mark) : null
  })
  const first = values[0]
  if (
    values.every((value) => {
      if (first === null || value === null) return first === value
      if (typeof first === 'object' && typeof value === 'object') {
        return markKey(first as unknown as TextMark) === markKey(value as unknown as TextMark)
      }
      return first === value
    })
  ) {
    return first
  }
  return 'mixed'
}

export function resolveMixedMarkState(doc: RichTextDocument, range: DocumentRange): MixedMarkState {
  const normalized = normalizeRange(doc, range)
  const samples = collectMarksInRange(doc, normalized)
  const blockTypes = new Set<string>()
  const aligns = new Set<string>()
  for (let i = normalized.start.blockIndex; i <= normalized.end.blockIndex; i++) {
    const block = doc.blocks[i]
    if (!block) continue
    blockTypes.add(block.type)
    aligns.add(block.align ?? 'left')
  }
  return {
    bold: booleanTri(samples, 'bold'),
    italic: booleanTri(samples, 'italic'),
    underline: booleanTri(samples, 'underline'),
    strikethrough: booleanTri(samples, 'strikethrough'),
    superscript: booleanTri(samples, 'superscript'),
    subscript: booleanTri(samples, 'subscript'),
    color: valueTri(samples, 'color', (mark) => (mark.type === 'color' ? mark.value : null)),
    highlight: valueTri(samples, 'highlight', (mark) =>
      mark.type === 'highlight' ? mark.value : null
    ),
    fontSize: valueTri(samples, 'fontSize', (mark) =>
      mark.type === 'fontSize' ? mark.value : null
    ),
    fontFamily: valueTri(samples, 'fontFamily', (mark) =>
      mark.type === 'fontFamily' ? mark.value : null
    ),
    letterSpacing: valueTri(samples, 'letterSpacing', (mark) =>
      mark.type === 'letterSpacing' ? mark.value : null
    ),
    outline: valueTri(samples, 'outline', (mark) => mark),
    shadow: valueTri(samples, 'shadow', (mark) => mark),
    blockType:
      blockTypes.size === 0
        ? 'paragraph'
        : blockTypes.size === 1
          ? (Array.from(blockTypes)[0] as MixedMarkState['blockType'])
          : 'mixed',
    align:
      aligns.size === 0
        ? null
        : aligns.size === 1
          ? (Array.from(aligns)[0] as MixedMarkState['align'])
          : 'mixed'
  }
}

export function resolveMixedBoxStyle(styles: Array<BoxStyle | undefined>): {
  backgroundColor: string | 'mixed' | null
  opacity: number | 'mixed' | null
  padding: BoxStyle['padding'] | 'mixed' | null
  borderRadius: number | 'mixed' | null
  borderWidth: number | 'mixed' | null
  borderColor: string | 'mixed' | null
  overflow: BoxStyle['overflow'] | 'mixed' | null
  minFontSizePt: number | 'mixed' | null
} {
  const pick = <T>(
    read: (style: BoxStyle | undefined) => T | null | undefined
  ): T | 'mixed' | null => {
    const values = styles.map((style) => read(style) ?? null)
    const first = values[0] ?? null
    if (values.every((value) => JSON.stringify(value) === JSON.stringify(first))) return first
    return 'mixed'
  }
  return {
    backgroundColor: pick((s) => s?.backgroundColor ?? null),
    opacity: pick((s) => s?.opacity ?? null),
    padding: pick((s) => s?.padding ?? null),
    borderRadius: pick((s) => s?.borderRadius ?? null),
    borderWidth: pick((s) => s?.borderWidth ?? null),
    borderColor: pick((s) => s?.borderColor ?? null),
    overflow: pick((s) => s?.overflow ?? null),
    minFontSizePt: pick((s) => s?.minFontSizePt ?? null)
  }
}

export function resolveMixedTextStyle(styles: Array<TextStyle | undefined>): {
  fontSize: number | 'mixed' | null
  lineHeight: number | 'mixed' | null
  paragraphSpacing: number | 'mixed' | null
} {
  const pick = <T>(
    read: (style: TextStyle | undefined) => T | null | undefined
  ): T | 'mixed' | null => {
    const values = styles.map((style) => read(style) ?? null)
    const first = values[0] ?? null
    if (values.every((value) => value === first)) return first
    return 'mixed'
  }
  return {
    fontSize: pick((s) => s?.fontSize ?? null),
    lineHeight: pick((s) => s?.lineHeight ?? null),
    paragraphSpacing: pick((s) => s?.paragraphSpacing ?? null)
  }
}
