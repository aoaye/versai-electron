import type {
  RichTextBlock,
  RichTextBlockType,
  RichTextDocument,
  RichTextSpan,
  TextMark
} from '../types'
import { hasMarkType, removeMarkType, toggleBooleanMark, upsertMark } from './marks'
import { cloneMarks, normalizeRichText } from './normalize'
import {
  absoluteToPosition,
  blockPlainText,
  clampPosition,
  documentPlainText,
  emptyDocument,
  isCollapsed,
  normalizeRange,
  positionToAbsolute,
  type DocumentPosition,
  type DocumentRange
} from './positions'

function cloneSpan(span: RichTextSpan): RichTextSpan {
  return {
    text: span.text,
    ...(span.marks ? { marks: cloneMarks(span.marks) } : {})
  }
}

function cloneBlock(block: RichTextBlock): RichTextBlock {
  return {
    ...block,
    spans: block.spans.map(cloneSpan)
  }
}

function cloneDoc(doc: RichTextDocument): RichTextDocument {
  return { blocks: doc.blocks.map(cloneBlock) }
}

function splitBlockAt(
  block: RichTextBlock,
  offset: number
): { before: RichTextSpan[]; after: RichTextSpan[] } {
  const before: RichTextSpan[] = []
  const after: RichTextSpan[] = []
  let remaining = Math.max(0, Math.min(offset, blockPlainText(block).length))
  let passed = false
  for (const span of block.spans) {
    if (passed) {
      after.push(cloneSpan(span))
      continue
    }
    if (remaining >= span.text.length) {
      before.push(cloneSpan(span))
      remaining -= span.text.length
      if (remaining === 0) passed = true
      continue
    }
    if (remaining > 0) {
      before.push({
        text: span.text.slice(0, remaining),
        ...(span.marks ? { marks: cloneMarks(span.marks) } : {})
      })
    }
    after.push({
      text: span.text.slice(remaining),
      ...(span.marks ? { marks: cloneMarks(span.marks) } : {})
    })
    passed = true
  }
  return {
    before: before.length > 0 ? before : [{ text: '' }],
    after: after.length > 0 ? after : [{ text: '' }]
  }
}

function mapSpansInBlockRange(
  block: RichTextBlock,
  startOffset: number,
  endOffset: number,
  map: (marks: TextMark[] | undefined) => TextMark[] | undefined
): RichTextBlock {
  const { before, after } = splitBlockAt(block, endOffset)
  const midSplit = splitBlockAt({ ...block, spans: before }, startOffset)
  const middle = midSplit.after.map((span) => {
    const nextMarks = map(span.marks)
    return nextMarks && nextMarks.length > 0
      ? { text: span.text, marks: nextMarks }
      : { text: span.text }
  })
  return {
    ...block,
    spans: [...midSplit.before, ...middle, ...after].filter(
      (span, index, arr) => span.text.length > 0 || arr.length === 1 || index === 0
    )
  }
}

function applyMarkMapper(
  doc: RichTextDocument,
  range: DocumentRange,
  map: (marks: TextMark[] | undefined) => TextMark[] | undefined
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  const next = cloneDoc(doc.blocks.length > 0 ? doc : emptyDocument())

  for (let i = normalized.start.blockIndex; i <= normalized.end.blockIndex; i++) {
    const block = next.blocks[i]!
    const startOffset = i === normalized.start.blockIndex ? normalized.start.offset : 0
    const endOffset =
      i === normalized.end.blockIndex ? normalized.end.offset : blockPlainText(block).length
    if (startOffset === endOffset) continue
    next.blocks[i] = mapSpansInBlockRange(block, startOffset, endOffset, map)
  }
  return normalizeRichText(next)
}

/** Apply mark to a non-collapsed range. Collapsed ranges store pending mark via storedMarks. */
export function applyMarkToRange(
  doc: RichTextDocument,
  range: DocumentRange,
  mark: TextMark
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  if (isCollapsed(normalized)) return normalizeRichText(doc)
  return applyMarkMapper(doc, normalized, (marks) => upsertMark(marks, mark))
}

export function removeMarkFromRange(
  doc: RichTextDocument,
  range: DocumentRange,
  type: TextMark['type']
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  if (isCollapsed(normalized)) return normalizeRichText(doc)
  return applyMarkMapper(doc, normalized, (marks) => {
    const next = removeMarkType(marks, type)
    return next.length > 0 ? next : undefined
  })
}

export function toggleMarkInRange(
  doc: RichTextDocument,
  range: DocumentRange,
  type: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript'
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  if (isCollapsed(normalized)) return normalizeRichText(doc)
  const sample = marksAtPosition(doc, normalized.start)
  const removing = hasMarkType(sample, type)
  return applyMarkMapper(doc, normalized, (marks) =>
    removing ? removeMarkType(marks, type) : toggleBooleanMark(marks, type)
  )
}

export function marksAtPosition(doc: RichTextDocument, pos: DocumentPosition): TextMark[] {
  const clamped = clampPosition(doc, pos)
  const block = doc.blocks[clamped.blockIndex]
  if (!block) return []
  let offset = clamped.offset
  // Prefer marks of the character to the right; at end of span use left.
  for (const span of block.spans) {
    if (offset < span.text.length) return span.marks ? [...span.marks] : []
    if (offset === span.text.length) {
      // continue — may land on next span start
    }
    offset -= span.text.length
  }
  const last = block.spans[block.spans.length - 1]
  return last?.marks ? [...last.marks] : []
}

export function setBlockType(
  doc: RichTextDocument,
  range: DocumentRange,
  type: RichTextBlockType
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  const next = cloneDoc(doc.blocks.length > 0 ? doc : emptyDocument())
  for (let i = normalized.start.blockIndex; i <= normalized.end.blockIndex; i++) {
    next.blocks[i] = { ...next.blocks[i]!, type }
  }
  return normalizeRichText(next)
}

export function setBlockAlign(
  doc: RichTextDocument,
  range: DocumentRange,
  align: NonNullable<RichTextBlock['align']>
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  const next = cloneDoc(doc.blocks.length > 0 ? doc : emptyDocument())
  for (let i = normalized.start.blockIndex; i <= normalized.end.blockIndex; i++) {
    next.blocks[i] = { ...next.blocks[i]!, align }
  }
  return normalizeRichText(next)
}

export function applyMarkToBlocks(
  doc: RichTextDocument,
  range: DocumentRange,
  mark: TextMark
): RichTextDocument {
  const normalized = normalizeRange(doc, range)
  return applyMarkToRange(
    doc,
    {
      start: { blockIndex: normalized.start.blockIndex, offset: 0 },
      end: {
        blockIndex: normalized.end.blockIndex,
        offset: blockPlainText(
          doc.blocks[normalized.end.blockIndex] ?? { type: 'paragraph', spans: [{ text: '' }] }
        ).length
      }
    },
    mark
  )
}

export function applyMarkToElement(doc: RichTextDocument, mark: TextMark): RichTextDocument {
  if (doc.blocks.length === 0)
    return applyMarkToRange(
      emptyDocument(),
      { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 0 } },
      mark
    )
  return applyMarkToRange(
    doc,
    {
      start: { blockIndex: 0, offset: 0 },
      end: {
        blockIndex: doc.blocks.length - 1,
        offset: blockPlainText(doc.blocks[doc.blocks.length - 1]!).length
      }
    },
    mark
  )
}

export function insertText(
  doc: RichTextDocument,
  range: DocumentRange,
  text: string,
  marks?: TextMark[]
): { document: RichTextDocument; caret: DocumentPosition } {
  const without = deleteRange(doc, range)
  const pos = without.caret
  const next = cloneDoc(without.document.blocks.length > 0 ? without.document : emptyDocument())
  const block = next.blocks[pos.blockIndex]!
  const { before, after } = splitBlockAt(block, pos.offset)
  const insertSpan: RichTextSpan =
    marks && marks.length > 0 ? { text, marks: cloneMarks(marks)! } : { text }
  next.blocks[pos.blockIndex] = {
    ...block,
    spans: [...before, insertSpan, ...after]
  }
  const normalized = normalizeRichText(next)
  const caretOffset = pos.offset + text.length
  return {
    document: normalized,
    caret: { blockIndex: pos.blockIndex, offset: caretOffset }
  }
}

export function deleteRange(
  doc: RichTextDocument,
  range: DocumentRange
): { document: RichTextDocument; caret: DocumentPosition } {
  const normalized = normalizeRange(doc, range)
  if (isCollapsed(normalized)) {
    return { document: normalizeRichText(doc), caret: normalized.start }
  }

  const next = cloneDoc(doc.blocks.length > 0 ? doc : emptyDocument())
  const start = normalized.start
  const end = normalized.end

  if (start.blockIndex === end.blockIndex) {
    const block = next.blocks[start.blockIndex]!
    const left = splitBlockAt(block, start.offset).before
    const right = splitBlockAt(block, end.offset).after
    next.blocks[start.blockIndex] = { ...block, spans: [...left, ...right] }
    return {
      document: normalizeRichText(next),
      caret: start
    }
  }

  const startBlock = next.blocks[start.blockIndex]!
  const endBlock = next.blocks[end.blockIndex]!
  const left = splitBlockAt(startBlock, start.offset).before
  const right = splitBlockAt(endBlock, end.offset).after
  const merged: RichTextBlock = {
    ...startBlock,
    spans: [...left, ...right]
  }
  next.blocks.splice(start.blockIndex, end.blockIndex - start.blockIndex + 1, merged)
  return {
    document: normalizeRichText(next),
    caret: start
  }
}

export function insertParagraphBreak(
  doc: RichTextDocument,
  range: DocumentRange
): { document: RichTextDocument; caret: DocumentPosition } {
  const deleted = deleteRange(doc, range)
  const pos = deleted.caret
  const next = cloneDoc(deleted.document)
  const block = next.blocks[pos.blockIndex]!
  const { before, after } = splitBlockAt(block, pos.offset)
  const first: RichTextBlock = { ...block, spans: before }
  const second: RichTextBlock = {
    type: 'paragraph',
    spans: after,
    ...(block.align ? { align: block.align } : {})
  }
  next.blocks.splice(pos.blockIndex, 1, first, second)
  return {
    document: normalizeRichText(next),
    caret: { blockIndex: pos.blockIndex + 1, offset: 0 }
  }
}

export function replaceDocumentText(
  doc: RichTextDocument,
  text: string,
  marks?: TextMark[]
): RichTextDocument {
  const lines = text.split('\n')
  const firstMarks = marks ?? marksAtPosition(doc, { blockIndex: 0, offset: 0 })
  return normalizeRichText({
    blocks: lines.map((line, index) => ({
      type: (doc.blocks[index]?.type ?? 'paragraph') as RichTextBlock['type'],
      ...(doc.blocks[index]?.align ? { align: doc.blocks[index]!.align } : {}),
      spans: [
        firstMarks.length > 0 && index === 0
          ? { text: line, marks: cloneMarks(firstMarks)! }
          : { text: line }
      ]
    }))
  })
}

export function documentFromPlainText(text: string): RichTextDocument {
  return normalizeRichText({
    blocks: text.split('\n').map((line) => ({
      type: 'paragraph' as const,
      spans: [{ text: line }]
    }))
  })
}

/**
 * Extract the inclusive-start / exclusive-end document range as a new document.
 * Built on the same position model as deleteRange — no second coordinate system.
 */
export function extractDocumentRange(
  doc: RichTextDocument,
  range: DocumentRange
): RichTextDocument {
  const source = doc.blocks.length > 0 ? doc : emptyDocument()
  const normalized = normalizeRange(source, range)
  if (isCollapsed(normalized)) {
    return emptyDocument()
  }

  const start = normalized.start
  const end = normalized.end

  if (start.blockIndex === end.blockIndex) {
    const block = source.blocks[start.blockIndex]!
    const afterStart = splitBlockAt(block, start.offset).after
    const slice = splitBlockAt({ ...block, spans: afterStart }, end.offset - start.offset).before
    return normalizeRichText({
      blocks: [{ ...block, spans: slice.length > 0 ? slice : [{ text: '' }] }]
    })
  }

  const blocks: RichTextBlock[] = []
  const startBlock = source.blocks[start.blockIndex]!
  blocks.push({ ...startBlock, spans: splitBlockAt(startBlock, start.offset).after })

  for (let i = start.blockIndex + 1; i < end.blockIndex; i++) {
    blocks.push(cloneBlock(source.blocks[i]!))
  }

  const endBlock = source.blocks[end.blockIndex]!
  blocks.push({ ...endBlock, spans: splitBlockAt(endBlock, end.offset).before })

  return normalizeRichText({
    blocks: blocks.length > 0 ? blocks : [{ type: 'paragraph', spans: [{ text: '' }] }]
  })
}

/** Insert a structured document at range (used for markdown/HTML-free paste). */
export function insertDocument(
  doc: RichTextDocument,
  range: DocumentRange,
  incoming: RichTextDocument
): { document: RichTextDocument; caret: DocumentPosition } {
  const deleted = deleteRange(doc, range)
  const incomingNorm = normalizeRichText(incoming.blocks.length > 0 ? incoming : emptyDocument())
  const pos = deleted.caret
  const next = cloneDoc(deleted.document.blocks.length > 0 ? deleted.document : emptyDocument())
  const host = next.blocks[pos.blockIndex]!
  const { before, after } = splitBlockAt(host, pos.offset)

  if (incomingNorm.blocks.length === 1) {
    const incomingBlock = incomingNorm.blocks[0]!
    next.blocks[pos.blockIndex] = {
      ...host,
      spans: [...before, ...incomingBlock.spans.map(cloneSpan), ...after]
    }
    const insertedLen = blockPlainText(incomingBlock).length
    return {
      document: normalizeRichText(next),
      caret: { blockIndex: pos.blockIndex, offset: pos.offset + insertedLen }
    }
  }

  const first = incomingNorm.blocks[0]!
  const last = incomingNorm.blocks[incomingNorm.blocks.length - 1]!
  const middle = incomingNorm.blocks.slice(1, -1)
  const beforeEmpty = blockPlainText({ ...host, spans: before }).length === 0
  const startBlock: RichTextBlock = {
    ...(beforeEmpty ? first : host),
    spans: [...before, ...first.spans.map(cloneSpan)]
  }
  const endBlock: RichTextBlock = {
    ...last,
    spans: [...last.spans.map(cloneSpan), ...after]
  }
  next.blocks.splice(pos.blockIndex, 1, startBlock, ...middle.map(cloneBlock), endBlock)
  const caretBlockIndex = pos.blockIndex + incomingNorm.blocks.length - 1
  return {
    document: normalizeRichText(next),
    caret: { blockIndex: caretBlockIndex, offset: blockPlainText(last).length }
  }
}

export function scaleFontSizes(doc: RichTextDocument, factor: number): RichTextDocument {
  if (factor === 1) return normalizeRichText(doc)
  return normalizeRichText({
    blocks: doc.blocks.map((block) => ({
      ...block,
      spans: block.spans.map((span) => {
        if (!span.marks) return span
        return {
          ...span,
          marks: span.marks.map((mark) =>
            mark.type === 'fontSize' ? { ...mark, value: mark.value * factor } : mark
          )
        }
      })
    }))
  })
}

export { documentPlainText, positionToAbsolute, absoluteToPosition, emptyDocument }
