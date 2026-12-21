import { detectLanguageDisplay, matchBook, type ParsedBible, type ParsedVerse } from './shared'

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function asPosInt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value)
  if (typeof value === 'string') return parseInt(value.trim(), 10) || 0
  return 0
}

/**
 * Parse JSON / FreeShow `.fsb` Bibles supporting:
 * 1. Flat verse array: `[{ book | bookNumber | bookName | b, chapter | c, verse | v, text | t }]`
 * 2. Nested object / FreeShow `.fsb`: `{ name?, abbreviation?, books: [{ number?, name, chapters: [...] }] }`
 * 3. Keyed map: `{ [book]: { [chapter]: { [verse]: text } } }`
 */
export function parseJsonBible(content: string, fallbackName: string): ParsedBible {
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Invalid JSON Bible file: ${msg}`)
  }

  const root = asRecord(raw)
  const translationName =
    asString(root?.name) || asString(root?.title) || asString(root?.translation) || fallbackName
  const translationAbbreviation =
    asString(root?.abbreviation || root?.abbrev || root?.shortName).toUpperCase() || fallbackName
  const languageTag = asString(root?.languageTag || root?.lang) || null
  const language = asString(root?.language) || detectLanguageDisplay('', languageTag) || 'English'
  const effectiveLang = languageTag ?? 'en'
  const verses: ParsedVerse[] = []

  // Shape 1: Flat array of verse objects
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const rec = asRecord(item)
      if (!rec) continue
      const rawBook =
        asString(rec.bookName) || asString(rec.book) || String(rec.bookNumber ?? rec.b ?? '')
      const numHint = asPosInt(rec.bookNumber ?? rec.book)
      const matched =
        (rawBook ? matchBook(rawBook, effectiveLang) : null) ||
        (numHint > 0 ? matchBook(String(numHint), effectiveLang) : null)
      const bookNumber = matched?.number ?? numHint
      const bookName = matched?.name ?? (rawBook || `Book ${bookNumber}`)
      const chapter = asPosInt(rec.chapter ?? rec.c)
      const verse = asPosInt(rec.verse ?? rec.v)
      const text = asString(rec.text ?? rec.t ?? rec.value)
      if (bookNumber > 0 && chapter > 0 && verse > 0 && text) {
        verses.push({ bookNumber, bookName, chapter, verse, text })
      }
    }
    return { translationName, translationAbbreviation, language, languageTag, verses }
  }

  if (!root) {
    return { translationName, translationAbbreviation, language, languageTag, verses }
  }

  // Shape 2: Nested `{ books: [...] }` (including FreeShow `.fsb`)
  if (Array.isArray(root.books)) {
    let seqBook = 0
    for (const bookEntry of root.books) {
      const b = asRecord(bookEntry)
      if (!b) continue
      seqBook++
      const rawName = asString(b.name || b.bookName || b.id)
      const rawNum = asPosInt(b.number ?? b.bookNumber)
      const matched =
        (rawName ? matchBook(rawName, effectiveLang) : null) ||
        (rawNum > 0 ? matchBook(String(rawNum), effectiveLang) : null)
      const bookNumber = matched?.number ?? (rawNum || seqBook)
      const bookName = matched?.name ?? (rawName || `Book ${bookNumber}`)
      const chapters = b.chapters
      if (!Array.isArray(chapters)) continue

      for (let cIdx = 0; cIdx < chapters.length; cIdx++) {
        const chEntry = chapters[cIdx]
        if (Array.isArray(chEntry)) {
          const chapter = cIdx + 1
          for (let vIdx = 0; vIdx < chEntry.length; vIdx++) {
            const text = asString(chEntry[vIdx])
            if (text) {
              verses.push({ bookNumber, bookName, chapter, verse: vIdx + 1, text })
            }
          }
          continue
        }
        const ch = asRecord(chEntry)
        if (!ch || !Array.isArray(ch.verses)) continue
        const chapter = asPosInt(ch.number ?? ch.chapter) || cIdx + 1
        for (let vIdx = 0; vIdx < ch.verses.length; vIdx++) {
          const vEntry = ch.verses[vIdx]
          if (typeof vEntry === 'string') {
            const text = vEntry.trim()
            if (text) verses.push({ bookNumber, bookName, chapter, verse: vIdx + 1, text })
            continue
          }
          const v = asRecord(vEntry)
          if (!v) continue
          const verse = asPosInt(v.number ?? v.verse) || vIdx + 1
          const text = asString(v.text ?? v.value ?? v.t)
          if (text) verses.push({ bookNumber, bookName, chapter, verse, text })
        }
      }
    }
    return { translationName, translationAbbreviation, language, languageTag, verses }
  }

  // Shape 3: Keyed map `{ [book]: { [chapter]: { [verse]: text } } }`
  let seqBook = 0
  for (const bookKey of Object.keys(root)) {
    if (!Object.hasOwn(root, bookKey)) continue
    const chaptersObj = asRecord(root[bookKey])
    if (!chaptersObj) continue
    seqBook++
    const matched = matchBook(bookKey, effectiveLang)
    const bookNumber = matched?.number ?? (asPosInt(bookKey) || seqBook)
    const bookName = matched?.name ?? bookKey

    for (const chKey of Object.keys(chaptersObj)) {
      if (!Object.hasOwn(chaptersObj, chKey)) continue
      const chapter = asPosInt(chKey)
      if (chapter <= 0) continue
      const versesObj = asRecord(chaptersObj[chKey])
      if (!versesObj) continue
      for (const vKey of Object.keys(versesObj)) {
        if (!Object.hasOwn(versesObj, vKey)) continue
        const verse = asPosInt(vKey)
        const text = asString(versesObj[vKey])
        if (verse > 0 && text) {
          verses.push({ bookNumber, bookName, chapter, verse, text })
        }
      }
    }
  }

  return { translationName, translationAbbreviation, language, languageTag, verses }
}
