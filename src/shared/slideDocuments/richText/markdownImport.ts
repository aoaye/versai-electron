import type { RichTextDocument, RichTextSpan, TextMark } from '../types'
import { normalizeRichText, stripHtmlLike } from './normalize'
import { documentFromPlainText } from './ops'

function pushSpan(spans: RichTextSpan[], text: string, marks: TextMark[]): void {
  if (!text) return
  spans.push(marks.length > 0 ? { text, marks: [...marks] } : { text })
}

/**
 * Convert markdown-ish shortcuts into structured marks.
 * Links become plain label text (URL discarded for presentation safety).
 * HTML tags are stripped — never stored.
 */
export function markdownToRichText(input: string): RichTextDocument {
  const cleaned = stripHtmlLike(input)
  const lines = cleaned.split(/\r?\n/)
  const blocks = lines.map((line) => {
    let type: 'paragraph' | 'bullet' | 'numbered' = 'paragraph'
    let body = line
    const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line)
    const numbered = /^(\s*)\d+\.\s+(.*)$/.exec(line)
    if (bullet) {
      type = 'bullet'
      body = bullet[2] ?? ''
    } else if (numbered) {
      type = 'numbered'
      body = numbered[2] ?? ''
    }
    return {
      type,
      spans: tokenizeInline(body)
    }
  })
  return normalizeRichText({
    blocks: blocks.length > 0 ? blocks : [{ type: 'paragraph', spans: [{ text: '' }] }]
  })
}

function tokenizeInline(text: string): RichTextSpan[] {
  const spans: RichTextSpan[] = []
  const pattern =
    /(\*\*\*[^*]+?\*\*\*|\*\*[^*]+?\*\*|\*[^*]+?\*|__[^_]+?__|_[^_]+?_|~~[^~]+?~~|`[^`]+?`|\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      pushSpan(spans, text.slice(last, match.index), [])
    }
    const token = match[0]!
    if (token.startsWith('***') && token.endsWith('***')) {
      pushSpan(spans, token.slice(3, -3), [{ type: 'bold' }, { type: 'italic' }])
    } else if (token.startsWith('**') && token.endsWith('**')) {
      pushSpan(spans, token.slice(2, -2), [{ type: 'bold' }])
    } else if (token.startsWith('__') && token.endsWith('__')) {
      pushSpan(spans, token.slice(2, -2), [{ type: 'bold' }])
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      pushSpan(spans, token.slice(2, -2), [{ type: 'strikethrough' }])
    } else if (token.startsWith('*') && token.endsWith('*')) {
      pushSpan(spans, token.slice(1, -1), [{ type: 'italic' }])
    } else if (token.startsWith('_') && token.endsWith('_')) {
      pushSpan(spans, token.slice(1, -1), [{ type: 'italic' }])
    } else if (token.startsWith('`') && token.endsWith('`')) {
      pushSpan(spans, token.slice(1, -1), [{ type: 'fontFamily', value: 'monospace' }])
    } else if (token.startsWith('[')) {
      const link = /\[([^\]]+)\]\(([^)]+)\)/.exec(token)
      // Links are metadata only — store label text, never interactive href.
      pushSpan(spans, link?.[1] ?? token, [{ type: 'underline' }])
    } else {
      pushSpan(spans, token, [])
    }
    last = match.index + token.length
  }
  if (last < text.length) pushSpan(spans, text.slice(last), [])
  return spans.length > 0 ? spans : [{ text: '' }]
}

/** Typing shortcut: convert a completed markdown token at caret into marks. */
export function applyMarkdownTypingShortcut(
  plainBeforeCaret: string
): { consumed: number; document: RichTextDocument } | null {
  const patterns: Array<{ re: RegExp; toDoc: (m: RegExpMatchArray) => RichTextDocument }> = [
    {
      re: /\*\*\*([^*]+)\*\*\*$/,
      toDoc: (m) =>
        normalizeRichText({
          blocks: [
            {
              type: 'paragraph',
              spans: [{ text: m[1]!, marks: [{ type: 'bold' }, { type: 'italic' }] }]
            }
          ]
        })
    },
    {
      re: /\*\*([^*]+)\*\*$/,
      toDoc: (m) =>
        normalizeRichText({
          blocks: [{ type: 'paragraph', spans: [{ text: m[1]!, marks: [{ type: 'bold' }] }] }]
        })
    },
    {
      re: /\*([^*]+)\*$/,
      toDoc: (m) =>
        normalizeRichText({
          blocks: [{ type: 'paragraph', spans: [{ text: m[1]!, marks: [{ type: 'italic' }] }] }]
        })
    },
    {
      re: /~~([^~]+)~~$/,
      toDoc: (m) =>
        normalizeRichText({
          blocks: [
            { type: 'paragraph', spans: [{ text: m[1]!, marks: [{ type: 'strikethrough' }] }] }
          ]
        })
    }
  ]
  for (const pattern of patterns) {
    const match = pattern.re.exec(plainBeforeCaret)
    if (match) {
      return { consumed: match[0]!.length, document: pattern.toDoc(match) }
    }
  }
  return null
}

export function pasteMarkdownOrPlain(text: string): RichTextDocument {
  const trimmed = text.trim()
  if (!trimmed) return documentFromPlainText('')
  if (/(\*\*|__|~~|^\s*[-*]\s|\d+\.\s|\[.+\]\(.+\))/m.test(text)) {
    return markdownToRichText(text)
  }
  return documentFromPlainText(stripHtmlLike(text))
}
