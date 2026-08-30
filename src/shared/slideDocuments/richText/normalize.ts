import type { RichTextBlock, RichTextDocument, RichTextSpan, TextMark } from '../types'
import { marksEqual, sortMarks } from './marks'
import { emptyDocument } from './positions'

const HTML_TAG_RE = /<\/?[a-zA-Z][^>]*>/
const HTML_ENTITY_RE = /&(?:#\d+|#x[\da-fA-F]+|[a-zA-Z]+);/

export function stripHtmlLike(text: string): string {
  return text
    .replace(HTML_TAG_RE, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

export function textContainsHtml(text: string): boolean {
  return HTML_TAG_RE.test(text) || HTML_ENTITY_RE.test(text)
}

export function documentContainsHtml(doc: RichTextDocument): boolean {
  return doc.blocks.some((block) => block.spans.some((span) => textContainsHtml(span.text)))
}

function normalizeSpan(span: RichTextSpan): RichTextSpan {
  const text = stripHtmlLike(span.text)
  const marks = span.marks && span.marks.length > 0 ? sortMarks(span.marks) : undefined
  return marks ? { text, marks } : { text }
}

function mergeSpans(spans: RichTextSpan[]): RichTextSpan[] {
  const merged: RichTextSpan[] = []
  for (const span of spans.map(normalizeSpan)) {
    const last = merged[merged.length - 1]
    if (last && marksEqual(last.marks, span.marks)) {
      last.text += span.text
      continue
    }
    if (span.text.length === 0 && merged.length > 0) continue
    merged.push({ ...span, marks: span.marks ? [...span.marks] : undefined })
  }
  if (merged.length === 0) return [{ text: '' }]
  return merged
}

function normalizeBlock(block: RichTextBlock): RichTextBlock {
  return {
    ...block,
    spans: mergeSpans(block.spans.length > 0 ? block.spans : [{ text: '' }])
  }
}

/** Merge adjacent identical spans, strip HTML-like text, ensure at least one block. */
export function normalizeRichText(doc: RichTextDocument): RichTextDocument {
  const blocks = (doc.blocks.length > 0 ? doc.blocks : emptyDocument().blocks).map(normalizeBlock)
  return { blocks }
}

/** Serialize structured document to JSON without embedding HTML markup in span text. */
export function serializeRichTextDocument(doc: RichTextDocument): string {
  return JSON.stringify(normalizeRichText(doc))
}

export function cloneMarks(marks: TextMark[] | undefined): TextMark[] | undefined {
  return marks ? marks.map((mark) => ({ ...mark })) : undefined
}
