import { matchBook, type ParsedVerse } from './shared'

/**
 * USFM parser (preserves existing behavior + cleans footnotes `\f ... \f*` and cross-refs `\x ... \x*`).
 */
export function parseUsfm(content: string, languageTag: string): ParsedVerse[] {
  const lines = content.split('\n')
  const verses: ParsedVerse[] = []

  let currentBookNumber = 0
  let currentBookName = ''
  let currentChapter = 0
  let sequenceBookNumber = 0

  for (let line of lines) {
    line = line.trim()
    if (!line) continue

    if (line.startsWith('\\id ')) {
      currentChapter = 0
      sequenceBookNumber++
      const code = line.split(/\s+/)[1] ?? ''
      const matched = matchBook(code, languageTag)
      if (matched) {
        currentBookNumber = matched.number
        currentBookName = matched.name
      } else {
        currentBookNumber = sequenceBookNumber
        currentBookName = code
      }
    } else if (line.startsWith('\\c ')) {
      const parts = line.split(/\s+/)
      currentChapter = parseInt(parts[1] ?? '0', 10) || 0
    } else if (line.startsWith('\\v ')) {
      const firstSpace = line.indexOf(' ', 3)
      if (firstSpace !== -1) {
        const verseStr = line.substring(3, firstSpace).trim()
        const verseNum = parseInt(verseStr, 10) || 0
        const text = line.substring(firstSpace + 1).trim()
        const cleanedText = text
          .replace(/\\f\b[\s\S]*?\\f\*/g, '')
          .replace(/\\x\b[\s\S]*?\\x\*/g, '')
          .replace(/\\[a-z0-9]+\*?/gi, '')
          .replace(/\s+/g, ' ')
          .trim()

        if (currentBookNumber > 0 && currentChapter > 0 && verseNum > 0 && cleanedText) {
          verses.push({
            bookNumber: currentBookNumber,
            bookName: currentBookName,
            chapter: currentChapter,
            verse: verseNum,
            text: cleanedText
          })
        }
      }
    }
  }

  return verses
}

const VPL_LINE_RE = /^(.+?)\s+(\d+):(\d+)(?:[\s\t]+)(.+)$/

/**
 * Verse-Per-Line `.txt` parser (e.g. `"Genesis 1:1 In the beginning..."`, `"1 John 3:16\t..."`).
 */
export function parseVpl(content: string, languageTag = 'en'): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = VPL_LINE_RE.exec(line)
    if (!match) continue
    const bookRef = match[1]!.replace(/\.$/, '').trim()
    const matched = matchBook(bookRef, languageTag)
    if (!matched) continue
    const chapter = parseInt(match[2]!, 10) || 0
    const verse = parseInt(match[3]!, 10) || 0
    const text = match[4]!.trim()
    if (chapter > 0 && verse > 0 && text) {
      verses.push({
        bookNumber: matched.number,
        bookName: matched.name,
        chapter,
        verse,
        text
      })
    }
  }
  return verses
}

const MD_BOOK_RE = /^#\s+(.+)$/
const MD_CHAPTER_RE = /^##\s+(?:chapter\s+)?(\d+)\b/i
const MD_VERSE_RE = /^(?:\*\*(\d+)\*\*|\^(\d+)\^|\[(\d+)\]|(\d+)\.)\s+(.+)$/

/**
 * Markdown Bible parser (`# Book`, `## Chapter N`, `1. verse` / `**1** verse` / `^1^ verse` / `[1] verse`).
 */
export function parseMarkdown(content: string, languageTag = 'en'): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNumber = 0
  let currentBookName = ''
  let currentChapter = 0

  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue

    const chMatch = MD_CHAPTER_RE.exec(line)
    if (chMatch) {
      currentChapter = parseInt(chMatch[1]!, 10) || 0
      continue
    }
    const bookMatch = MD_BOOK_RE.exec(line)
    if (bookMatch) {
      const matched = matchBook(bookMatch[1]!.trim(), languageTag)
      if (matched) {
        currentBookNumber = matched.number
        currentBookName = matched.name
        currentChapter = 0
      }
      continue
    }
    const vMatch = MD_VERSE_RE.exec(line)
    if (vMatch && currentBookNumber > 0 && currentChapter > 0) {
      const verse = parseInt(vMatch[1] ?? vMatch[2] ?? vMatch[3] ?? vMatch[4] ?? '0', 10) || 0
      const text = vMatch[5]!.trim()
      if (verse > 0 && text) {
        verses.push({
          bookNumber: currentBookNumber,
          bookName: currentBookName,
          chapter: currentChapter,
          verse,
          text
        })
      }
    }
  }

  return verses
}
