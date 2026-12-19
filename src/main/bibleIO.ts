import { resolveBookAlias } from '../db/repositories/bookAliasRepository'
import { resolveAliasLanguageTag } from '../shared/bookAliasNormalization'

export interface MatchedBook {
  number: number
  name: string
  code: string
}

export interface ParsedVerse {
  bookNumber: number
  bookName: string
  chapter: number
  verse: number
  text: string
}

export interface ParsedBible {
  translationName: string
  language: string
  languageTag: string | null
  verses: ParsedVerse[]
  translationAbbreviation?: string
}

/**
 * Decode common HTML entities.
 */
export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

/**
 * Detects format and parses a Bible file content string.
 */
export function parseBibleFile(content: string, fileName: string): ParsedBible {
  const trimmed = content.trim()
  if (!trimmed) {
    throw new Error('Bible file content is empty')
  }

  const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
  let parsed: ParsedBible

  // 1. OSIS Detection: contains <osisText or osisIDWork
  if (trimmed.includes('<osisText') || trimmed.includes('<osis')) {
    const languageTag = resolveAliasLanguageTag(detectLanguageTag(trimmed))
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseOsis(trimmed, languageTag)
    }
  }
  // 2. USX Detection: contains <usx
  else if (trimmed.includes('<usx')) {
    const languageTag = resolveAliasLanguageTag(detectLanguageTag(trimmed))
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseUsx(trimmed, languageTag)
    }
  }
  // 3. Zefania XML Detection: contains <XMLBIBLE> or <BIBLEBOOK>
  else if (trimmed.includes('<XMLBIBLE') || trimmed.includes('<BIBLEBOOK')) {
    const languageTag = resolveAliasLanguageTag(detectLanguageTag(trimmed))
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseZefania(trimmed, languageTag)
    }
  }
  // 4. OpenSong XML Detection: starts with xml and has <bible
  else if (trimmed.includes('<bible') && !trimmed.includes('<BIBLEBOOK')) {
    const languageTag = resolveAliasLanguageTag(detectLanguageTag(trimmed))
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseOpenSong(trimmed, languageTag)
    }
  }
  // 5. Fallback: Parse as USFM format
  else if (trimmed.includes('\\id') || trimmed.includes('\\c') || trimmed.includes('\\v')) {
    parsed = {
      translationName: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseUsfm(trimmed, 'en')
    }
  } else {
    throw new Error('Unsupported Bible translation file format.')
  }

  if (!parsed || !parsed.verses || parsed.verses.length === 0) {
    throw new Error(
      'No verses could be parsed from the file. Please ensure the file is a valid, supported Bible format and contains readable scripture content.'
    )
  }

  parsed.translationAbbreviation = detectTranslationAbbreviation(trimmed, fileNameWithoutExt)

  return parsed
}

/**
 * Helper to match book code/name to canonical number and standard name.
 */
export function matchBook(identifier: string, languageTag = 'en'): MatchedBook | null {
  const resolved = resolveBookAlias(identifier, languageTag)
  if (!resolved) return null
  return {
    number: resolved.bookNumber,
    name: resolved.displayName,
    code: resolved.bookId
  }
}

function detectTranslationName(content: string, fallback: string): string {
  // Try Zefania biblename attribute
  let match = content.match(/<XMLBible\s+[^>]*?biblename=(["'])(.*?)\1/i)
  if (match) return match[2].trim()

  // Try title tag
  match = content.match(/<title>([^<]+)<\/title>/i)
  if (match) return match[1].trim()

  // Try OpenSong: <bible translation="..."
  match = content.match(/<bible[^>]*?translation=["']([^"']+)["']/i)
  if (match) return match[1].trim()

  // Try OSIS osisIDWork
  match = content.match(/<osisText[^>]*?osisIDWork=["']([^"']+)["']/i)
  if (match) return match[1].trim()

  return fallback
}

function detectTranslationAbbreviation(content: string, fallback: string): string {
  // Try Zefania <identifier>
  let match = content.match(/<identifier(?:\s+[^>]*)?>([^<]+)<\/identifier>/i)
  if (match) return match[1].trim().toUpperCase()

  // Try Zefania XMLBible biblename if it's short (like ASV, KJV)
  match = content.match(/<XMLBible\s+[^>]*?biblename=(["'])(.*?)\1/i)
  if (match) {
    const val = match[2].trim().toUpperCase()
    if (val.length <= 8) return val
  }

  // Try OSIS osisIDWork
  match = content.match(/<osisText[^>]*?osisIDWork=["']([^"']+)["']/i)
  if (match) {
    const val = match[1].trim().toUpperCase()
    if (val.length <= 8) return val
  }

  // Try OpenSong translation attribute
  match = content.match(/<bible[^>]*?translation=["']([^"']+)["']/i)
  if (match) {
    const val = match[1].trim().toUpperCase()
    if (val.length <= 8) return val
  }

  return fallback
}

function detectLanguageTag(content: string): string | null {
  let match = content.match(/xml:lang=["']([^"']+)["']/i)
  if (match) {
    return normalizeLanguageTag(match[1].trim())
  }

  match = content.match(/\slang=["']([^"']+)["']/i)
  if (match) {
    return normalizeLanguageTag(match[1].trim())
  }

  return null
}

function normalizeLanguageTag(tag: string): string | null {
  const normalized = tag.trim().replace(/_/g, '-')
  if (!normalized) {
    return null
  }
  return normalized
}

function detectLanguageDisplay(content: string): string {
  const tag = detectLanguageTag(content)
  if (tag) {
    try {
      const display = new Intl.DisplayNames(['en'], { type: 'language' }).of(tag.split('-')[0])
      if (display) {
        return display
      }
    } catch {
      return tag
    }
    return tag
  }

  return 'English'
}

/**
 * OpenSong Parser
 */
function parseOpenSong(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []

  // Extract book tags: <b n="Genesis"> ... </b>
  const bookRegex = /<b\s+n="([^"]+)">([\s\S]*?)<\/b>/gi
  const chapterRegex = /<c\s+n="([0-9]+)">([\s\S]*?)<\/c>/gi
  const verseRegex = /<v\s+n="([0-9]+)">([^<]*)<\/v>/gi

  let bookMatch
  let sequenceBookNumber = 0

  while ((bookMatch = bookRegex.exec(xmlContent)) !== null) {
    sequenceBookNumber++
    const rawBookName = bookMatch[1]
    const matchedBook = matchBook(rawBookName, languageTag)
    const bookNum = matchedBook ? matchedBook.number : sequenceBookNumber
    const bookName = matchedBook ? matchedBook.name : rawBookName

    const bookContent = bookMatch[2]
    let chapterMatch

    while ((chapterMatch = chapterRegex.exec(bookContent)) !== null) {
      const chapterNum = parseInt(chapterMatch[1], 10) || 0
      const chapterContent = chapterMatch[2]

      let verseMatch
      while ((verseMatch = verseRegex.exec(chapterContent)) !== null) {
        const verseNum = parseInt(verseMatch[1], 10) || 0
        const text = decodeHtmlEntities(verseMatch[2].trim())

        if (bookNum > 0 && chapterNum > 0 && verseNum > 0) {
          verses.push({
            bookNumber: bookNum,
            bookName,
            chapter: chapterNum,
            verse: verseNum,
            text
          })
        }
      }
    }
  }

  return verses
}

/**
 * Zefania Parser
 */
function parseZefania(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []

  const bookRegex = /<BIBLEBOOK\s+([^>]*?)>([\s\S]*?)<\/BIBLEBOOK>/gi
  const chapterRegex = /<CHAPTER\s+([^>]*?)>([\s\S]*?)<\/CHAPTER>/gi
  const verseRegex = /<VERS\s+([^>]*?)>([^<]*)<\/VERS>/gi

  let bookMatch
  while ((bookMatch = bookRegex.exec(xmlContent)) !== null) {
    const bookAttrs = bookMatch[1]
    const bookContent = bookMatch[2]

    const numMatch = bookAttrs.match(/bnumber=["']([0-9]+)["']/i)
    const nameMatch = bookAttrs.match(/bname=["']([^"']+)["']/i)

    if (!numMatch) continue

    const rawBookNumber = parseInt(numMatch[1], 10)
    const rawBookName = nameMatch ? nameMatch[1] : `Book ${rawBookNumber}`

    const matchedBook =
      matchBook(rawBookName, languageTag) || matchBook(String(rawBookNumber), languageTag)
    const bookNum = matchedBook ? matchedBook.number : rawBookNumber
    const bookName = matchedBook ? matchedBook.name : rawBookName

    let chapterMatch
    while ((chapterMatch = chapterRegex.exec(bookContent)) !== null) {
      const chapterAttrs = chapterMatch[1]
      const chapterContent = chapterMatch[2]

      const chNumMatch = chapterAttrs.match(/cnumber=["']([0-9]+)["']/i)
      if (!chNumMatch) continue

      const chapterNum = parseInt(chNumMatch[1], 10) || 0

      let verseMatch
      while ((verseMatch = verseRegex.exec(chapterContent)) !== null) {
        const verseAttrs = verseMatch[1]
        const verseText = verseMatch[2]

        const vNumMatch = verseAttrs.match(/vnumber=["']([0-9]+)["']/i)
        if (!vNumMatch) continue

        const verseNum = parseInt(vNumMatch[1], 10) || 0
        const text = decodeHtmlEntities(verseText.trim())

        if (bookNum > 0 && chapterNum > 0 && verseNum > 0) {
          verses.push({
            bookNumber: bookNum,
            bookName,
            chapter: chapterNum,
            verse: verseNum,
            text
          })
        }
      }
    }
  }

  return verses
}

/**
 * OSIS Parser
 */
function parseOsis(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []

  // Regex to match book segments
  const bookRegex = /<div[^>]*?type="book"[^>]*?osisID="([^"]+)"[^>]*?>([\s\S]*?)<\/div>/gi
  const chapterRegex =
    /<chapter[^>]*?osisID="[^"]+\.([0-9]+)"[^>]*?>([\s\S]*?)(?=<chapter|<\/div>|$)/gi
  const verseRegex =
    /<verse[^>]*?osisID="[^"]+\.[0-9]+\.([0-9]+)"[^>]*?>([\s\S]*?)(?=<verse|<\/chapter>|$)/gi

  let bookMatch
  let sequenceBookNumber = 0

  while ((bookMatch = bookRegex.exec(xmlContent)) !== null) {
    sequenceBookNumber++
    const osisBookCode = bookMatch[1]
    const matchedBook = matchBook(osisBookCode, languageTag)
    const bookNum = matchedBook ? matchedBook.number : sequenceBookNumber
    const bookName = matchedBook ? matchedBook.name : osisBookCode

    const bookContent = bookMatch[2]
    let chapterMatch

    while ((chapterMatch = chapterRegex.exec(bookContent)) !== null) {
      const chapterNum = parseInt(chapterMatch[1], 10) || 0
      const chapterContent = chapterMatch[2]

      let verseMatch
      while ((verseMatch = verseRegex.exec(chapterContent)) !== null) {
        const verseNum = parseInt(verseMatch[1], 10) || 0
        // Clean out child XML tags inside verse text
        const rawText = verseMatch[2].replace(/<[^>]*>/g, '').trim()
        const text = decodeHtmlEntities(rawText)

        if (bookNum > 0 && chapterNum > 0 && verseNum > 0) {
          verses.push({
            bookNumber: bookNum,
            bookName,
            chapter: chapterNum,
            verse: verseNum,
            text
          })
        }
      }
    }
  }

  return verses
}

/**
 * USX Parser
 */
function parseUsx(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  const tokens = xmlContent.split(/(<book|<chapter|<verse)/g)

  let currentBookInfo: MatchedBook | { number: number; name: string } | null = null
  let currentChapter = 0
  let sequenceBookNumber = 0

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok === '<book') {
      currentChapter = 0
      currentBookInfo = null
      const match = tokens[i + 1]?.match(/code="([^"]+)"/)
      if (match) {
        sequenceBookNumber++
        const code = match[1]
        currentBookInfo = matchBook(code, languageTag) || { number: sequenceBookNumber, name: code }
      }
    } else if (tok === '<chapter') {
      const match = tokens[i + 1]?.match(/number="([0-9]+)"/)
      if (match) {
        currentChapter = parseInt(match[1], 10) || 0
      }
    } else if (tok === '<verse') {
      // USX 3 places sid after style, and XML attributes are unordered.
      // End-of-verse markers have eid but no number.
      const content = tokens[i + 1] ?? ''
      const end = content.indexOf('>')
      if (end < 0) continue
      const attributes = content.slice(0, end)
      const verseMatch = attributes.match(/\bnumber=["']([0-9]+)["']/)
      if (verseMatch && currentBookInfo && currentChapter > 0) {
        const verseNum = Number(verseMatch[1])
        const rawText = content
          .slice(end + 1)
          .replace(/<note\b[^>]*>[\s\S]*?<\/note>/gi, '')
          .replace(/<[^>]*>/g, '')
          .trim()
        const text = decodeHtmlEntities(rawText)

        if (currentBookInfo.number > 0 && currentChapter > 0 && verseNum > 0) {
          verses.push({
            bookNumber: currentBookInfo.number,
            bookName: currentBookInfo.name,
            chapter: currentChapter,
            verse: verseNum,
            text
          })
        }
      }
    }
  }

  return verses
}

/**
 * USFM Parser
 */
function parseUsfm(content: string, languageTag: string): ParsedVerse[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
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
      const code = line.split(/\s+/)[1]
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
      currentChapter = parseInt(parts[1], 10) || 0
    } else if (line.startsWith('\\v ')) {
      const firstSpace = line.indexOf(' ', 3)
      if (firstSpace !== -1) {
        const verseStr = line.substring(3, firstSpace).trim()
        const verseNum = parseInt(verseStr, 10) || 0
        const text = line.substring(firstSpace + 1).trim()

        // Strip other USFM markers like \add, \f, etc.
        const cleanedText = text.replace(/\\\w+\*?/g, '').trim()

        if (currentBookNumber > 0 && currentChapter > 0 && verseNum > 0) {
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
