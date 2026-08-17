export interface CanonicalBook {
  number: number
  name: string
  code: string
  aliases: string[]
}

export const CANONICAL_BOOKS: CanonicalBook[] = [
  { number: 1, name: 'Genesis', code: 'GEN', aliases: ['gen', 'genesis', 'ge', 'gn'] },
  { number: 2, name: 'Exodus', code: 'EXO', aliases: ['ex', 'exo', 'exodus', 'exod'] },
  { number: 3, name: 'Leviticus', code: 'LEV', aliases: ['lev', 'leviticus', 'le', 'lv'] },
  { number: 4, name: 'Numbers', code: 'NUM', aliases: ['num', 'numbers', 'nu', 'nm', 'nb'] },
  {
    number: 5,
    name: 'Deuteronomy',
    code: 'DEU',
    aliases: ['deu', 'deuteronomy', 'dt', 'de', 'deut']
  },
  { number: 6, name: 'Joshua', code: 'JOS', aliases: ['jos', 'joshua', 'josh', 'js'] },
  { number: 7, name: 'Judges', code: 'JDG', aliases: ['jdg', 'judges', 'judg', 'jg'] },
  { number: 8, name: 'Ruth', code: 'RUT', aliases: ['rut', 'ruth', 'ru', 'rth'] },
  {
    number: 9,
    name: '1 Samuel',
    code: '1SA',
    aliases: ['1sa', '1 samuel', '1sam', '1s', 'i samuel', 'i sam', 'i sam.']
  },
  {
    number: 10,
    name: '2 Samuel',
    code: '2SA',
    aliases: ['2sa', '2 samuel', '2sam', '2s', 'ii samuel', 'ii sam', 'ii sam.']
  },
  {
    number: 11,
    name: '1 Kings',
    code: '1KI',
    aliases: ['1ki', '1 kings', '1king', '1k', 'i kings', 'i ki', 'i kings.']
  },
  {
    number: 12,
    name: '2 Kings',
    code: '2KI',
    aliases: ['2ki', '2 kings', '2king', '2k', 'ii kings', 'ii ki', 'ii kings.']
  },
  {
    number: 13,
    name: '1 Chronicles',
    code: '1CH',
    aliases: ['1ch', '1 chronicles', '1chron', '1chr', 'i chronicles', 'i chr']
  },
  {
    number: 14,
    name: '2 Chronicles',
    code: '2CH',
    aliases: ['2ch', '2 chronicles', '2chron', '2chr', 'ii chronicles', 'ii chr']
  },
  { number: 15, name: 'Ezra', code: 'EZR', aliases: ['ezr', 'ezra', 'ez'] },
  { number: 16, name: 'Nehemiah', code: 'NEH', aliases: ['neh', 'nehemiah', 'ne'] },
  { number: 17, name: 'Esther', code: 'EST', aliases: ['est', 'esther', 'es'] },
  { number: 18, name: 'Job', code: 'JOB', aliases: ['job', 'jb'] },
  { number: 19, name: 'Psalms', code: 'PSA', aliases: ['psa', 'psalms', 'ps', 'psalm', 'pss'] },
  { number: 20, name: 'Proverbs', code: 'PRO', aliases: ['pro', 'proverbs', 'pr', 'prov'] },
  {
    number: 21,
    name: 'Ecclesiastes',
    code: 'ECC',
    aliases: ['ecc', 'ecclesiastes', 'ec', 'eccle']
  },
  {
    number: 22,
    name: 'Song of Solomon',
    code: 'SNG',
    aliases: ['sng', 'song of solomon', 'song', 'songs', 'canticles', 'song of songs']
  },
  { number: 23, name: 'Isaiah', code: 'ISA', aliases: ['isa', 'isaiah', 'is'] },
  { number: 24, name: 'Jeremiah', code: 'JER', aliases: ['jer', 'jeremiah', 'je', 'jr'] },
  {
    number: 25,
    name: 'Lamentations',
    code: 'LAM',
    aliases: ['lam', 'lamentations', 'la', 'lamer']
  },
  { number: 26, name: 'Ezekiel', code: 'EZK', aliases: ['ezk', 'ezekiel', 'eze', 'ek'] },
  { number: 27, name: 'Daniel', code: 'DAN', aliases: ['dan', 'daniel', 'dn', 'dl'] },
  { number: 28, name: 'Hosea', code: 'HOS', aliases: ['hos', 'hosea', 'ho'] },
  { number: 29, name: 'Joel', code: 'JOL', aliases: ['jol', 'joel', 'jl', 'joe'] },
  { number: 30, name: 'Amos', code: 'AMO', aliases: ['amo', 'amos', 'am'] },
  { number: 31, name: 'Obadiah', code: 'OBD', aliases: ['obd', 'obadiah', 'ob', 'oba'] },
  { number: 32, name: 'Jonah', code: 'JON', aliases: ['jon', 'jonah', 'jh'] },
  { number: 33, name: 'Micah', code: 'MIC', aliases: ['mic', 'micah', 'mi', 'mc'] },
  { number: 34, name: 'Nahum', code: 'NAH', aliases: ['nah', 'nahum', 'na', 'nm'] },
  { number: 35, name: 'Habakkuk', code: 'HAB', aliases: ['hab', 'habakkuk', 'hb', 'habk'] },
  { number: 36, name: 'Zephaniah', code: 'ZEP', aliases: ['zep', 'zephaniah', 'zp', 'zeph'] },
  { number: 37, name: 'Haggai', code: 'HAG', aliases: ['hag', 'haggai', 'hg'] },
  { number: 38, name: 'Zechariah', code: 'ZEC', aliases: ['zec', 'zechariah', 'zc'] },
  { number: 39, name: 'Malachi', code: 'MAL', aliases: ['mal', 'malachi', 'ml'] },
  { number: 40, name: 'Matthew', code: 'MAT', aliases: ['mat', 'matthew', 'mt'] },
  { number: 41, name: 'Mark', code: 'MRK', aliases: ['mrk', 'mark', 'mk'] },
  { number: 42, name: 'Luke', code: 'LUK', aliases: ['luk', 'luke', 'lk'] },
  { number: 43, name: 'John', code: 'JHN', aliases: ['jhn', 'john', 'jn'] },
  { number: 44, name: 'Acts', code: 'ACT', aliases: ['act', 'acts', 'ac'] },
  { number: 45, name: 'Romans', code: 'ROM', aliases: ['rom', 'romans', 'ro', 'rm'] },
  {
    number: 46,
    name: '1 Corinthians',
    code: '1CO',
    aliases: ['1co', '1 corinthians', '1cor', 'i corinthians', 'i cor']
  },
  {
    number: 47,
    name: '2 Corinthians',
    code: '2CO',
    aliases: ['2co', '2 corinthians', '2cor', 'ii corinthians', 'ii cor']
  },
  { number: 48, name: 'Galatians', code: 'GAL', aliases: ['gal', 'galatians', 'ga'] },
  { number: 49, name: 'Ephesians', code: 'EPH', aliases: ['eph', 'ephesians', 'ep'] },
  { number: 50, name: 'Philippians', code: 'PHP', aliases: ['php', 'philippians', 'phil', 'pp'] },
  { number: 51, name: 'Colossians', code: 'COL', aliases: ['col', 'colossians', 'co'] },
  {
    number: 52,
    name: '1 Thessalonians',
    code: '1TH',
    aliases: ['1th', '1 thessalonians', '1thess', '1thes', 'i thessalonians']
  },
  {
    number: 53,
    name: '2 Thessalonians',
    code: '2TH',
    aliases: ['2th', '2 thessalonians', '2thess', '2thes', 'ii thessalonians']
  },
  {
    number: 54,
    name: '1 Timothy',
    code: '1TI',
    aliases: ['1ti', '1 timothy', '1tim', 'i timothy', 'i tim']
  },
  {
    number: 55,
    name: '2 Timothy',
    code: '2TI',
    aliases: ['2ti', '2 timothy', '2tim', 'ii timothy', 'ii tim']
  },
  { number: 56, name: 'Titus', code: 'TIT', aliases: ['tit', 'titus', 'ti'] },
  { number: 57, name: 'Philemon', code: 'PHM', aliases: ['phm', 'philemon', 'pm'] },
  { number: 58, name: 'Hebrews', code: 'HEB', aliases: ['heb', 'hebrews', 'he'] },
  { number: 59, name: 'James', code: 'JAS', aliases: ['jas', 'james', 'jm', 'jas.'] },
  {
    number: 60,
    name: '1 Peter',
    code: '1PE',
    aliases: ['1pe', '1 peter', '1pet', 'i peter', 'i pet']
  },
  {
    number: 61,
    name: '2 Peter',
    code: '2PE',
    aliases: ['2pe', '2 peter', '2pet', 'ii peter', 'ii pet']
  },
  { number: 62, name: '1 John', code: '1JN', aliases: ['1jn', '1 john', '1j', 'i john', 'i jn'] },
  { number: 63, name: '2 John', code: '2JN', aliases: ['2jn', '2 john', '2j', 'ii john', 'ii jn'] },
  {
    number: 64,
    name: '3 John',
    code: '3JN',
    aliases: ['3jn', '3 john', '3j', 'iii john', 'iii jn']
  },
  { number: 65, name: 'Jude', code: 'JUD', aliases: ['jud', 'jude', 'jd'] },
  {
    number: 66,
    name: 'Revelation',
    code: 'REV',
    aliases: ['rev', 'revelation', 're', 'rev.', 'apocalypse']
  }
]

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
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseOsis(trimmed)
    }
  }
  // 2. USX Detection: contains <usx
  else if (trimmed.includes('<usx')) {
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseUsx(trimmed)
    }
  }
  // 3. Zefania XML Detection: contains <XMLBIBLE> or <BIBLEBOOK>
  else if (trimmed.includes('<XMLBIBLE') || trimmed.includes('<BIBLEBOOK')) {
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseZefania(trimmed)
    }
  }
  // 4. OpenSong XML Detection: starts with xml and has <bible
  else if (trimmed.includes('<bible') && !trimmed.includes('<BIBLEBOOK')) {
    parsed = {
      translationName: detectTranslationName(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed),
      languageTag: detectLanguageTag(trimmed),
      verses: parseOpenSong(trimmed)
    }
  }
  // 5. Fallback: Parse as USFM format
  else if (trimmed.includes('\\id') || trimmed.includes('\\c') || trimmed.includes('\\v')) {
    parsed = {
      translationName: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseUsfm(trimmed)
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
export function matchBook(identifier: string): CanonicalBook | null {
  const clean = identifier.trim().toLowerCase()
  for (const book of CANONICAL_BOOKS) {
    if (
      book.name.toLowerCase() === clean ||
      book.code.toLowerCase() === clean ||
      book.aliases.includes(clean)
    ) {
      return book
    }
  }
  return null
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
function parseOpenSong(xmlContent: string): ParsedVerse[] {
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
    const matchedBook = matchBook(rawBookName)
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
function parseZefania(xmlContent: string): ParsedVerse[] {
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

    const matchedBook = matchBook(rawBookName) || matchBook(String(rawBookNumber))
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
function parseOsis(xmlContent: string): ParsedVerse[] {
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
    const matchedBook = matchBook(osisBookCode)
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
function parseUsx(xmlContent: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  const tokens = xmlContent.split(/(<book|<chapter|<verse)/g)

  let currentBookInfo: CanonicalBook | { number: number; name: string } | null = null
  let currentChapter = 0
  let sequenceBookNumber = 0

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok === '<book') {
      const match = tokens[i + 1]?.match(/code="([^"]+)"/)
      if (match) {
        sequenceBookNumber++
        const code = match[1]
        currentBookInfo = matchBook(code) || { number: sequenceBookNumber, name: code }
      }
    } else if (tok === '<chapter') {
      const match = tokens[i + 1]?.match(/number="([0-9]+)"/)
      if (match) {
        currentChapter = parseInt(match[1], 10) || 0
      }
    } else if (tok === '<verse') {
      const tagMatch = tokens[i + 1]?.match(/number="([0-9]+)" style="v"\s*\/>([\s\S]*?)$/)
      if (tagMatch && currentBookInfo && currentChapter > 0) {
        const verseNum = parseInt(tagMatch[1], 10) || 0
        const rawText = tagMatch[2].replace(/<[^>]*>/g, '').trim()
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
function parseUsfm(content: string): ParsedVerse[] {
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
      sequenceBookNumber++
      const code = line.split(/\s+/)[1]
      const matched = matchBook(code)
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
