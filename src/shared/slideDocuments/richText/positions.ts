import type { RichTextBlock, RichTextDocument } from '../types'

export interface DocumentPosition {
  blockIndex: number
  /** UTF-16 offset within the block's plain text. */
  offset: number
}

export interface DocumentRange {
  start: DocumentPosition
  end: DocumentPosition
}

export function emptyDocument(): RichTextDocument {
  return { blocks: [{ type: 'paragraph', spans: [{ text: '' }] }] }
}

export function blockPlainText(block: RichTextBlock): string {
  return block.spans.map((span) => span.text).join('')
}

export function documentPlainText(doc: RichTextDocument): string {
  return doc.blocks.map(blockPlainText).join('\n')
}

export function clampPosition(doc: RichTextDocument, pos: DocumentPosition): DocumentPosition {
  if (doc.blocks.length === 0) return { blockIndex: 0, offset: 0 }
  const blockIndex = Math.max(0, Math.min(pos.blockIndex, doc.blocks.length - 1))
  const len = blockPlainText(doc.blocks[blockIndex]!).length
  return { blockIndex, offset: Math.max(0, Math.min(pos.offset, len)) }
}

export function normalizeRange(doc: RichTextDocument, range: DocumentRange): DocumentRange {
  const start = clampPosition(doc, range.start)
  const end = clampPosition(doc, range.end)
  if (
    start.blockIndex > end.blockIndex ||
    (start.blockIndex === end.blockIndex && start.offset > end.offset)
  ) {
    return { start: end, end: start }
  }
  return { start, end }
}

export function isCollapsed(range: DocumentRange): boolean {
  return range.start.blockIndex === range.end.blockIndex && range.start.offset === range.end.offset
}

export function comparePositions(a: DocumentPosition, b: DocumentPosition): number {
  if (a.blockIndex !== b.blockIndex) return a.blockIndex - b.blockIndex
  return a.offset - b.offset
}

/** Flatten document offsets treating newlines as block separators (length 1). */
export function positionToAbsolute(doc: RichTextDocument, pos: DocumentPosition): number {
  const clamped = clampPosition(doc, pos)
  let absolute = 0
  for (let i = 0; i < clamped.blockIndex; i++) {
    absolute += blockPlainText(doc.blocks[i]!).length + 1
  }
  return absolute + clamped.offset
}

export function absoluteToPosition(doc: RichTextDocument, absolute: number): DocumentPosition {
  if (doc.blocks.length === 0) return { blockIndex: 0, offset: 0 }
  let remaining = Math.max(0, absolute)
  for (let i = 0; i < doc.blocks.length; i++) {
    const len = blockPlainText(doc.blocks[i]!).length
    if (remaining <= len || i === doc.blocks.length - 1) {
      return { blockIndex: i, offset: Math.min(remaining, len) }
    }
    remaining -= len + 1
  }
  const last = doc.blocks.length - 1
  return { blockIndex: last, offset: blockPlainText(doc.blocks[last]!).length }
}

export function selectionKeyFromRange(range: DocumentRange): string {
  return `${range.start.blockIndex}:${range.start.offset}-${range.end.blockIndex}:${range.end.offset}`
}
