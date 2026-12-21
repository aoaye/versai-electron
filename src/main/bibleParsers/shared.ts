import { resolveBookAlias, resolveBookByNumber } from '../../db/repositories/bookAliasRepository'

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

export const MAX_RAW_BIBLE_BYTES = 50 * 1024 * 1024
export const MAX_ZIP_ENTRIES = 256
export const MAX_ZIP_ENTRY_BYTES = 25 * 1024 * 1024
export const MAX_ZIP_TOTAL_BYTES = 100 * 1024 * 1024

export const BIBLE_INSTALL_EXTENSIONS = [
  'xml',
  'usx',
  'osis',
  'usfm',
  'sfm',
  'txt',
  'csv',
  'tsv',
  'json',
  'fsb',
  'md',
  'zip'
] as const

export function stripBomAndNormalize(content: string): string {
  const withoutBom = content.startsWith('\uFEFF') ? content.slice(1) : content
  return withoutBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&lsquo;/g, '‘')
    .replace(/&rsquo;/g, '’')
    .replace(/&ldquo;/g, '“')
    .replace(/&rdquo;/g, '”')
    .replace(/&#x([0-9a-fA-F]+);/g, (raw, hex: string) => {
      const cp = parseInt(hex, 16)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw
    })
    .replace(/&#([0-9]+);/g, (raw, dec: string) => {
      const cp = parseInt(dec, 10)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : raw
    })
    .replace(/&amp;/g, '&')
}

/**
 * Match a book code, name, alias, or canonical 1-based book number.
 */
export function matchBook(identifier: string, languageTag = 'en'): MatchedBook | null {
  const trimmed = identifier.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) {
    const byNum = resolveBookByNumber(parseInt(trimmed, 10), languageTag)
    if (byNum) {
      return {
        number: byNum.bookNumber,
        name: byNum.displayName,
        code: byNum.bookId
      }
    }
  }
  const resolved = resolveBookAlias(trimmed, languageTag)
  if (!resolved) return null
  return {
    number: resolved.bookNumber,
    name: resolved.displayName,
    code: resolved.bookId
  }
}

/**
 * Linear XML attribute parser (ReDoS-safe). Returns lowercase attribute names.
 */
export function parseXmlAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  let i = 0
  const len = attrStr.length
  while (i < len) {
    while (i < len && /\s/.test(attrStr[i]!)) i++
    if (i >= len || attrStr[i] === '/' || attrStr[i] === '>') break
    const nameStart = i
    while (i < len && !/[\s=/>]/.test(attrStr[i]!)) i++
    const name = attrStr.slice(nameStart, i).toLowerCase()
    while (i < len && /\s/.test(attrStr[i]!)) i++
    if (attrStr[i] !== '=') {
      if (name) attrs[name] = ''
      continue
    }
    i++ // skip '='
    while (i < len && /\s/.test(attrStr[i]!)) i++
    if (i >= len) break
    const quote = attrStr[i]
    let value = ''
    if (quote === '"' || quote === "'") {
      i++
      const valStart = i
      while (i < len && attrStr[i] !== quote) i++
      value = attrStr.slice(valStart, i)
      if (i < len) i++
    } else {
      const valStart = i
      while (i < len && !/[\s/>]/.test(attrStr[i]!)) i++
      value = attrStr.slice(valStart, i)
    }
    if (name) attrs[name] = value
  }
  return attrs
}

/**
 * Linear inline XML cleaner (ReDoS-safe). Drops bodies of `skipTags` (e.g. note, reference),
 * turns `<br/>` into a space, strips remaining tags, collapses whitespace, and decodes entities.
 */
export function cleanInlineXml(
  raw: string,
  skipTags: readonly string[] = ['note', 'reference', 'ref', 'fn', 'f', 'x', 'title']
): string {
  const skipSet = new Set(skipTags.map((t) => t.toLowerCase()))
  const skipStack: string[] = []
  let out = ''
  let i = 0
  const len = raw.length

  while (i < len) {
    const lt = raw.indexOf('<', i)
    if (lt === -1) {
      if (skipStack.length === 0) out += raw.slice(i)
      break
    }
    if (skipStack.length === 0 && lt > i) {
      out += raw.slice(i, lt)
    }
    if (raw.startsWith('<!--', lt)) {
      const commentEnd = raw.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? len : commentEnd + 3
      continue
    }
    const gt = raw.indexOf('>', lt + 1)
    if (gt === -1) break
    const tagBody = raw.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!tagBody || tagBody.startsWith('?') || tagBody.startsWith('!')) continue

    const isClose = tagBody.startsWith('/')
    const isSelfClose = tagBody.endsWith('/')
    const nameRaw = isClose ? tagBody.slice(1).trim() : tagBody
    let nameEnd = 0
    while (nameEnd < nameRaw.length && !/[\s/>]/.test(nameRaw[nameEnd]!)) nameEnd++
    const tagName = nameRaw.slice(0, nameEnd).toLowerCase()

    if (isClose) {
      if (skipStack.length > 0 && skipStack[skipStack.length - 1] === tagName) {
        skipStack.pop()
      }
      continue
    }
    if (tagName === 'br' && skipStack.length === 0) {
      out += ' '
      continue
    }
    if (!isSelfClose && skipSet.has(tagName)) {
      skipStack.push(tagName)
    }
  }

  return decodeHtmlEntities(out).replace(/\s+/g, ' ').trim()
}

export function normalizeLanguageTag(tag: string): string | null {
  const normalized = tag.trim().replace(/_/g, '-')
  return normalized || null
}

const XML_METADATA_SCAN_LIMIT = 16384

export function detectLanguageTag(content: string): string | null {
  const head = content.slice(0, XML_METADATA_SCAN_LIMIT)
  let match = head.match(/xml:lang=["']([^"']+)["']/i)
  if (match) return normalizeLanguageTag(match[1]!)
  match = head.match(/\slang=["']([^"']+)["']/i)
  if (match) return normalizeLanguageTag(match[1]!)
  return null
}

export function detectLanguageDisplay(content: string, explicitTag?: string | null): string {
  const tag = explicitTag ?? detectLanguageTag(content)
  if (tag) {
    try {
      const display = new Intl.DisplayNames(['en'], { type: 'language' }).of(tag.split('-')[0]!)
      if (display) return display
    } catch {
      return tag
    }
    return tag
  }
  return 'English'
}

export function detectXmlTranslationName(content: string, fallback: string): string {
  const head = content.slice(0, XML_METADATA_SCAN_LIMIT)
  let match = head.match(/<XMLBible\s+[^>]*?\bbiblename=(["'])(.*?)\1/i)
  if (match?.[2]?.trim()) return match[2].trim()

  match = head.match(/<DC\.Title[^>]*>([^<]+)<\/DC\.Title>/i)
  if (match?.[1]?.trim()) return decodeHtmlEntities(match[1].trim())

  match = head.match(/<title>([^<]+)<\/title>/i)
  if (match?.[1]?.trim()) return decodeHtmlEntities(match[1].trim())

  match = head.match(/<bible\s[^>]*?\b(?:translation|biblename|name)=["']([^"']+)["']/i)
  if (match?.[1]?.trim()) return decodeHtmlEntities(match[1].trim())

  match = head.match(/<osisText\s[^>]*?\bosisIDWork=["']([^"']+)["']/i)
  if (match?.[1]?.trim()) return match[1].trim()

  return fallback
}

export function detectXmlTranslationAbbreviation(content: string, fallback: string): string {
  const head = content.slice(0, XML_METADATA_SCAN_LIMIT)
  let match = head.match(/<identifier(?:\s+[^>]*)?>([^<]+)<\/identifier>/i)
  if (match?.[1]?.trim()) return match[1].trim().toUpperCase()

  match = head.match(/<XMLBible\s+[^>]*?\bbiblename=(["'])(.*?)\1/i)
  if (match?.[2]?.trim()) {
    const val = match[2].trim().toUpperCase()
    if (val.length <= 8) return val
  }

  match = head.match(/<osisText\s[^>]*?\bosisIDWork=["']([^"']+)["']/i)
  if (match?.[1]?.trim()) {
    const val = match[1].trim().toUpperCase()
    if (val.length <= 8) return val
  }

  match = head.match(/<bible\s[^>]*?\b(?:translation|biblename|name)=["']([^"']+)["']/i)
  if (match?.[1]?.trim()) {
    const val = match[1].trim().toUpperCase()
    if (val.length <= 8) return val
    const paren = match[1].match(/\(([A-Za-z0-9]{2,8})\)/)
    if (paren?.[1]) return paren[1].toUpperCase()
  }

  return fallback
}

/**
 * Deduplicate verses by `(bookNumber, chapter, verse)` (first non-empty text wins)
 * and sort canonically so SQLite primary-key insertion never collides.
 */
export function dedupeAndSortVerses(verses: readonly ParsedVerse[]): ParsedVerse[] {
  const byKey = new Map<string, ParsedVerse>()
  for (const v of verses) {
    if (v.bookNumber <= 0 || v.chapter <= 0 || v.verse <= 0) continue
    const text = v.text.trim()
    if (!text) continue
    const key = `${v.bookNumber}:${v.chapter}:${v.verse}`
    if (!byKey.has(key)) {
      byKey.set(key, { ...v, text })
    }
  }
  return [...byKey.values()].sort(
    (a, b) => a.bookNumber - b.bookNumber || a.chapter - b.chapter || a.verse - b.verse
  )
}
