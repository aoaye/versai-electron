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

function lineRangeForText(
  content: string,
  text: string,
  searchFrom = 0
): { lineStart: number; lineEnd: number } | null {
  const lines = sectionLines(content)
  const chunkLines = text.split('\n')
  if (chunkLines.length === 0) return null

  for (let start = searchFrom; start <= lines.length - chunkLines.length; start += 1) {
    let matched = true
    for (let i = 0; i < chunkLines.length; i += 1) {
      if ((lines[start + i] ?? '').trim() !== (chunkLines[i] ?? '').trim()) {
        matched = false
        break
      }
    }
    if (matched) {
      return { lineStart: start, lineEnd: start + chunkLines.length - 1 }
    }
  }
  return null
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

    let cursor = 0
    return texts.map((text) => {
      const range = lineRangeForText(content, text, cursor)
      if (range) {
        cursor = range.lineEnd + 1
        return { text, ...range }
      }
      const chunkLineCount = text.split('\n').length
      const lineStart = cursor
      const lineEnd = Math.min(cursor + chunkLineCount - 1, contentLines.length - 1)
      cursor = lineEnd + 1
      return { text, lineStart, lineEnd }
    })
  }

  if (!section.label) {
    return stanzaChunks(content)
  }

  return [{ text: content.trim(), lineStart: 0, lineEnd: sectionLines(content).length - 1 }]
}
