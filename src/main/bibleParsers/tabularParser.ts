import { matchBook, type ParsedVerse } from './shared'

/**
 * Linear RFC-4180 CSV/TSV tokenizer (handles quoted fields, embedded commas/tabs,
 * `""` escaped quotes, and embedded newlines).
 */
export function parseDelimitedRows(content: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0
  const len = content.length

  while (i < len) {
    const ch = content[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      field += ch
      i++
      continue
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true
      i++
      continue
    }
    if (ch === delimiter) {
      row.push(field)
      field = ''
      i++
      continue
    }
    if (ch === '\n') {
      row.push(field)
      if (row.some((cell) => cell.trim().length > 0)) rows.push(row)
      row = []
      field = ''
      i++
      continue
    }
    field += ch
    i++
  }

  row.push(field)
  if (row.some((cell) => cell.trim().length > 0)) rows.push(row)
  return rows
}

function detectDelimiter(content: string, fileName: string): ',' | '\t' {
  if (/\.tsv$/i.test(fileName)) return '\t'
  if (/\.csv$/i.test(fileName)) return ','
  const firstLines = content
    .split('\n')
    .slice(0, 5)
    .filter((l) => l.trim().length > 0)
  const tabCount = firstLines.reduce((sum, l) => sum + (l.match(/\t/g)?.length ?? 0), 0)
  const commaCount = firstLines.reduce((sum, l) => sum + (l.match(/,/g)?.length ?? 0), 0)
  return tabCount >= commaCount && tabCount > 0 ? '\t' : ','
}

const HEADER_BOOK_RE = /^(?:book|book_?id|book_?num(?:ber)?|orig_book_index|b)$/
const HEADER_BOOK_NAME_RE = /^(?:book_?name|bookname)$/
const HEADER_CHAPTER_RE = /^(?:chapter|orig_chapter|c)$/
const HEADER_VERSE_RE = /^(?:verse|orig_verse|v)$/
const HEADER_TEXT_RE = /^(?:text|scripture|verse_?text|t)$/

function matchHeaderColumns(row: readonly string[]): {
  bookCol: number
  bookNameCol: number
  chapterCol: number
  verseCol: number
  textCol: number
} | null {
  const header = row.map((c) => c.trim().toLowerCase())
  const hBook = header.findIndex((h) => HEADER_BOOK_RE.test(h))
  const hBookName = header.findIndex((h) => HEADER_BOOK_NAME_RE.test(h))
  const hChapter = header.findIndex((h) => HEADER_CHAPTER_RE.test(h))
  const hVerse = header.findIndex((h) => HEADER_VERSE_RE.test(h))
  const hText = header.findIndex((h) => HEADER_TEXT_RE.test(h))
  if (hChapter === -1 || hVerse === -1 || hText === -1 || (hBook === -1 && hBookName === -1)) {
    return null
  }
  return {
    bookCol: hBook !== -1 ? hBook : hBookName,
    bookNameCol: hBookName,
    chapterCol: hChapter,
    verseCol: hVerse,
    textCol: hText
  }
}

/**
 * Parse 4-column (`book,chapter,verse,text`) or 5-column (`book,bookName,chapter,verse,text`)
 * CSV / TSV / Unbound Bible exports.
 */
export function parseTabularBible(
  content: string,
  fileName: string,
  languageTag = 'en'
): ParsedVerse[] {
  const delimiter = detectDelimiter(content, fileName)
  const rows = parseDelimitedRows(content, delimiter)
  if (rows.length === 0) return []

  let startIdx = 0
  let bookCol = 0
  let bookNameCol = -1
  let chapterCol = 1
  let verseCol = 2
  let textCol = 3

  const headerCols = matchHeaderColumns(rows[0]!)
  if (headerCols) {
    startIdx = 1
    bookCol = headerCols.bookCol
    bookNameCol = headerCols.bookNameCol
    chapterCol = headerCols.chapterCol
    verseCol = headerCols.verseCol
    textCol = headerCols.textCol
  } else if (rows[0]!.length >= 5) {
    // Headerless 5-column: bookNum, bookName, chapter, verse, text
    const maybeCh = parseInt(rows[0]![2]!.trim(), 10)
    const maybeVs = parseInt(rows[0]![3]!.trim(), 10)
    if (Number.isFinite(maybeCh) && maybeCh > 0 && Number.isFinite(maybeVs) && maybeVs > 0) {
      bookCol = 0
      bookNameCol = 1
      chapterCol = 2
      verseCol = 3
      textCol = 4
    }
  }

  const verses: ParsedVerse[] = []
  for (let r = startIdx; r < rows.length; r++) {
    const row = rows[r]!
    if (row.length < 4) continue
    const rawBook = (bookCol >= 0 ? row[bookCol] : '')?.trim() ?? ''
    const rawBookName = (bookNameCol >= 0 ? row[bookNameCol] : '')?.trim() ?? ''
    const chapter = parseInt(row[chapterCol]?.trim() ?? '0', 10) || 0
    const verse = parseInt(row[verseCol]?.trim() ?? '0', 10) || 0
    const text = row[textCol]?.trim() ?? ''
    if (!text || chapter <= 0 || verse <= 0) continue

    const matched =
      (rawBookName ? matchBook(rawBookName, languageTag) : null) ||
      (rawBook ? matchBook(rawBook, languageTag) : null)
    const bookNumber = matched?.number ?? (parseInt(rawBook, 10) || 0)
    const bookName = matched?.name ?? (rawBookName || rawBook || `Book ${bookNumber}`)
    if (bookNumber > 0) {
      verses.push({ bookNumber, bookName, chapter, verse, text })
    }
  }

  return verses
}
