import type { ParsedSection } from '../types'
import type { DisplayTemplateSplitRules } from '../displayTemplates/types'
import { applySplitRules, effectiveSplitRules } from '../textMeasurement/applySplitRules'
import { documentPlainText } from '../slideDocuments/richText/positions'

export interface SectionSlideChunk {
  text: string
  lineStart: number
  lineEnd: number
}

function sectionLines(content: string): string[] {
  return content.split('\n')
}

/**
 * Match a complete sequence of pages to source line spans. A page may end
 * mid-word or mid-line. Whitespace runs may vary. Only page edges can divide a word.
 */
export function alignLyricPages(lines: string[], pages: string[]): SectionSlideChunk[] | null {
  const source = lines.join('\n')
  let cursor = 0
  let line = 0
  const result: SectionSlideChunk[] = []
  function skipWhitespace(): void {
    while (cursor < source.length && /\s/u.test(source[cursor])) {
      if (source[cursor] === '\n') line++
      cursor++
    }
  }
  for (const page of pages) {
    const text = page.trim()
    if (!text) return null
    skipWhitespace()
    const lineStart = line
    const words = text.split(/\s+/u)
    for (const [index, word] of words.entries()) {
      if (index > 0) {
        const start = cursor
        skipWhitespace()
        if (start === cursor) return null
      }
      if (!source.startsWith(word, cursor)) return null
      cursor += word.length
    }
    result.push({ text: page, lineStart, lineEnd: line })
  }
  skipWhitespace()
  return cursor === source.length ? result : null
}

function stanzaChunks(content: string): SectionSlideChunk[] {
  const lines = sectionLines(content)
  const chunks: SectionSlideChunk[] = []
  let stanzaStart = 0
  let i = 0
  while (i < lines.length) {
    if (lines[i] === '' || /^\s*$/.test(lines[i] ?? '')) {
      if (i > stanzaStart) {
        const text = lines.slice(stanzaStart, i).join('\n').trim()
        if (text) {
          chunks.push({ text, lineStart: stanzaStart, lineEnd: i - 1 })
        }
      }
      while (i < lines.length && (lines[i] === '' || /^\s*$/.test(lines[i] ?? ''))) {
        i += 1
      }
      stanzaStart = i
      continue
    }
    i += 1
  }
  if (stanzaStart < lines.length) {
    const text = lines.slice(stanzaStart).join('\n').trim()
    if (text) {
      chunks.push({ text, lineStart: stanzaStart, lineEnd: lines.length - 1 })
    }
  }
  return chunks
}

/**
 * Mirror lyricsToSlides chunking for a section, returning line index ranges.
 */
export function splitSectionIntoSlideChunks(
  section: ParsedSection,
  rules?: DisplayTemplateSplitRules | null,
  languageTag?: string | null
): SectionSlideChunk[] {
  const content = section.content
  if (!content.trim()) return []

  const hasRules = effectiveSplitRules(rules) !== null
  if (hasRules) {
    const contentLines = sectionLines(content)
    const texts = applySplitRules(content, rules, { languageTag, lineMode: 'newline' })
      .map((doc) => documentPlainText(doc).trim())
      .filter(Boolean)

    return alignLyricPages(contentLines, texts) ?? stanzaChunks(content)
  }

  if (!section.label) {
    return stanzaChunks(content)
  }

  return [{ text: content.trim(), lineStart: 0, lineEnd: sectionLines(content).length - 1 }]
}
