import { cleanInlineXml, matchBook, parseXmlAttributes, type ParsedVerse } from './shared'

/**
 * OpenSong XML parser: `<bible><b><c><v>...</v></c></b></bible>` (linear, comment-safe)
 */
export function parseOpenSong(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false
  let sequenceBookNumber = 0

  const flushVerse = (): void => {
    if (!inVerse) return
    const text = cleanInlineXml(verseBuf)
    if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
      verses.push({
        bookNumber: currentBookNum,
        bookName: currentBookName,
        chapter: currentChapter,
        verse: currentVerse,
        text
      })
    }
    inVerse = false
    verseBuf = ''
  }

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const commentEnd = xmlContent.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? len : commentEnd + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (tagName === 'v' || tagName === 'c' || tagName === 'b') {
        flushVerse()
        if (tagName === 'c') currentChapter = 0
        if (tagName === 'b') {
          currentBookNum = 0
          currentBookName = ''
          currentChapter = 0
        }
      } else if (inVerse) {
        verseBuf += `<${rawTag}>`
      }
      continue
    }

    if (tagName === 'b') {
      flushVerse()
      currentChapter = 0
      const attrs = parseXmlAttributes(attrStr)
      const rawBookName = (attrs.n ?? attrs.name ?? '').trim()
      if (!rawBookName) {
        currentBookNum = 0
        currentBookName = ''
        continue
      }
      sequenceBookNumber++
      const matchedBook = matchBook(rawBookName, languageTag)
      currentBookNum = matchedBook ? matchedBook.number : sequenceBookNumber
      currentBookName = matchedBook ? matchedBook.name : rawBookName
    } else if (tagName === 'c') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      currentChapter = parseInt(attrs.n ?? attrs.number ?? '0', 10) || 0
    } else if (tagName === 'v') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      const verseNum = parseInt(attrs.n ?? attrs.number ?? '0', 10) || 0
      if (!isSelfClose && verseNum > 0) {
        currentVerse = verseNum
        inVerse = true
        verseBuf = ''
      }
    } else if (inVerse) {
      verseBuf += `<${rawTag}>`
    }
  }

  flushVerse()
  return verses
}

/**
 * Beblia / Holy-Bible-XML parser:
 * `<bible translation="..."><testament><book number="1"><chapter number="1"><verse number="1">...</verse>`
 */
export function parseBeblia(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false
  let sequenceBookNumber = 0
  let skipDepth = 0
  const skipTags = new Set(['note', 'reference', 'ref', 'fn', 'title'])

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse && skipDepth === 0) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && skipDepth === 0 && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const end = xmlContent.indexOf('-->', lt + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (skipTags.has(tagName) && skipDepth > 0) {
        skipDepth--
      } else if (tagName === 'verse' && inVerse) {
        const text = cleanInlineXml(verseBuf)
        if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
          verses.push({
            bookNumber: currentBookNum,
            bookName: currentBookName,
            chapter: currentChapter,
            verse: currentVerse,
            text
          })
        }
        inVerse = false
        verseBuf = ''
      } else if (tagName === 'chapter') {
        currentChapter = 0
        inVerse = false
        verseBuf = ''
      } else if (tagName === 'book') {
        currentBookNum = 0
        currentBookName = ''
        currentChapter = 0
        inVerse = false
        verseBuf = ''
      }
      continue
    }

    if (tagName === 'book') {
      const attrs = parseXmlAttributes(attrStr)
      sequenceBookNumber++
      const numAttr = parseInt(attrs.number ?? attrs.bnumber ?? attrs.id ?? '0', 10) || 0
      const nameAttr = (attrs.name ?? attrs.bname ?? '').trim()
      const matched =
        (nameAttr ? matchBook(nameAttr, languageTag) : null) ||
        (numAttr > 0 ? matchBook(String(numAttr), languageTag) : null)
      currentBookNum = matched ? matched.number : numAttr || sequenceBookNumber
      currentBookName = matched ? matched.name : nameAttr || `Book ${currentBookNum}`
      currentChapter = 0
      inVerse = false
      verseBuf = ''
      continue
    }

    if (tagName === 'chapter') {
      const attrs = parseXmlAttributes(attrStr)
      currentChapter = parseInt(attrs.number ?? attrs.cnumber ?? attrs.id ?? '0', 10) || 0
      inVerse = false
      verseBuf = ''
      continue
    }

    if (tagName === 'verse') {
      const attrs = parseXmlAttributes(attrStr)
      currentVerse = parseInt(attrs.number ?? attrs.vnumber ?? attrs.id ?? '0', 10) || 0
      verseBuf = ''
      inVerse = !isSelfClose && currentVerse > 0
      skipDepth = 0
      continue
    }

    if (inVerse) {
      if (tagName === 'br' && skipDepth === 0) {
        verseBuf += ' '
      } else if (!isSelfClose && skipTags.has(tagName)) {
        skipDepth++
      }
    }
  }

  return verses
}

/**
 * Zefania XML parser (linear, comment-safe; hardened for `<NOTE>`, `<STYLE>`, `<BR/>`, and missing `bname`/`bsname`).
 */
export function parseZefania(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false

  const flushVerse = (): void => {
    if (!inVerse) return
    const text = cleanInlineXml(verseBuf, ['note', 'caption', 'title'])
    if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
      verses.push({
        bookNumber: currentBookNum,
        bookName: currentBookName,
        chapter: currentChapter,
        verse: currentVerse,
        text
      })
    }
    inVerse = false
    verseBuf = ''
  }

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const commentEnd = xmlContent.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? len : commentEnd + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (tagName === 'vers' || tagName === 'chapter' || tagName === 'biblebook') {
        flushVerse()
        if (tagName === 'chapter') currentChapter = 0
        if (tagName === 'biblebook') {
          currentBookNum = 0
          currentBookName = ''
          currentChapter = 0
        }
      } else if (inVerse) {
        verseBuf += `<${rawTag}>`
      }
      continue
    }

    if (tagName === 'biblebook') {
      flushVerse()
      currentChapter = 0
      const attrs = parseXmlAttributes(attrStr)
      const rawBookNumber = parseInt(attrs.bnumber ?? '0', 10) || 0
      if (rawBookNumber <= 0) {
        currentBookNum = 0
        currentBookName = ''
        continue
      }
      const rawBookName = (attrs.bname ?? attrs.bsname ?? '').trim()
      const matchedBook =
        (rawBookName ? matchBook(rawBookName, languageTag) : null) ||
        matchBook(String(rawBookNumber), languageTag)
      currentBookNum = matchedBook ? matchedBook.number : rawBookNumber
      currentBookName = matchedBook ? matchedBook.name : rawBookName || `Book ${rawBookNumber}`
    } else if (tagName === 'chapter') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      currentChapter = parseInt(attrs.cnumber ?? '0', 10) || 0
    } else if (tagName === 'vers') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      const verseNum = parseInt(attrs.vnumber ?? '0', 10) || 0
      if (!isSelfClose && verseNum > 0) {
        currentVerse = verseNum
        inVerse = true
        verseBuf = ''
      }
    } else if (inVerse) {
      verseBuf += `<${rawTag}>`
    }
  }

  flushVerse()
  return verses
}

function parseOsisVerseId(osisId: string): { book: string; chapter: number; verse: number } | null {
  const first = osisId.trim().split(/\s+/)[0]
  if (!first) return null
  const parts = first.split('.')
  if (parts.length < 3) return null
  const chapter = parseInt(parts[1]!, 10) || 0
  const verse = parseInt(parts[2]!, 10) || 0
  if (chapter <= 0 || verse <= 0) return null
  return { book: parts[0]!, chapter, verse }
}

function parseOsisChapterId(osisId: string): { book?: string; chapter: number } | null {
  const first = osisId.trim().split(/\s+/)[0]
  if (!first) return null
  const parts = first.split('.')
  if (parts.length === 2) {
    const chapter = parseInt(parts[1]!, 10) || 0
    return chapter > 0 ? { book: parts[0], chapter } : null
  }
  return null
}

/**
 * Linear OSIS parser supporting BOTH container (`<verse osisID="...">...</verse>`)
 * and milestone (`<verse sID="..." osisID="..."/> ... <verse eID="..."/>`) forms.
 */
export function parseOsis(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false
  let sequenceBookNumber = 0
  let skipDepth = 0
  const skipTags = new Set(['note', 'title', 'header', 'reference', 'rdg'])

  const flushVerse = (): void => {
    if (!inVerse) return
    const text = cleanInlineXml(verseBuf, ['note', 'title', 'reference', 'rdg'])
    if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
      verses.push({
        bookNumber: currentBookNum,
        bookName: currentBookName,
        chapter: currentChapter,
        verse: currentVerse,
        text
      })
    }
    inVerse = false
    verseBuf = ''
  }

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse && skipDepth === 0) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && skipDepth === 0 && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const end = xmlContent.indexOf('-->', lt + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (skipTags.has(tagName) && skipDepth > 0) {
        skipDepth--
      } else if (tagName === 'verse') {
        flushVerse()
      } else if (tagName === 'chapter') {
        flushVerse()
      }
      continue
    }

    if (tagName === 'div') {
      const attrs = parseXmlAttributes(attrStr)
      if ((attrs.type ?? '').toLowerCase() === 'book' && attrs.osisid) {
        flushVerse()
        sequenceBookNumber++
        const matched = matchBook(attrs.osisid, languageTag)
        currentBookNum = matched ? matched.number : sequenceBookNumber
        currentBookName = matched ? matched.name : attrs.osisid
        currentChapter = 0
      }
      continue
    }

    if (tagName === 'chapter') {
      const attrs = parseXmlAttributes(attrStr)
      if (attrs.eid) {
        flushVerse()
        continue
      }
      if (attrs.osisid) {
        const ch = parseOsisChapterId(attrs.osisid)
        if (ch) {
          flushVerse()
          if (ch.book && currentBookNum === 0) {
            sequenceBookNumber++
            const matched = matchBook(ch.book, languageTag)
            currentBookNum = matched ? matched.number : sequenceBookNumber
            currentBookName = matched ? matched.name : ch.book
          }
          currentChapter = ch.chapter
        }
      }
      continue
    }

    if (tagName === 'verse') {
      const attrs = parseXmlAttributes(attrStr)
      if (attrs.eid) {
        flushVerse()
        continue
      }
      const parsedId = attrs.osisid ? parseOsisVerseId(attrs.osisid) : null
      if (parsedId) {
        flushVerse()
        const matched = matchBook(parsedId.book, languageTag)
        if (matched) {
          currentBookNum = matched.number
          currentBookName = matched.name
        }
        currentChapter = parsedId.chapter
        currentVerse = parsedId.verse
        inVerse = true
        verseBuf = ''
        skipDepth = 0
      }
      continue
    }

    if (inVerse) {
      if (tagName === 'br' || tagName === 'lb') {
        if (skipDepth === 0) verseBuf += ' '
      } else if (!isSelfClose && skipTags.has(tagName)) {
        skipDepth++
      }
    }
  }
  flushVerse()
  return verses
}

/**
 * Linear USX 2.0 / 3.0 parser supporting milestone `<verse number="..." sid="..."/> ... <verse eid="..."/>`.
 */
export function parseUsx(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false
  let sequenceBookNumber = 0
  let skipDepth = 0
  const skipTags = new Set(['note', 'ref'])

  const flushVerse = (): void => {
    if (!inVerse) return
    const text = cleanInlineXml(verseBuf, ['note', 'ref'])
    if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
      verses.push({
        bookNumber: currentBookNum,
        bookName: currentBookName,
        chapter: currentChapter,
        verse: currentVerse,
        text
      })
    }
    inVerse = false
    verseBuf = ''
  }

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse && skipDepth === 0) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && skipDepth === 0 && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const end = xmlContent.indexOf('-->', lt + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (skipTags.has(tagName) && skipDepth > 0) skipDepth--
      continue
    }

    if (tagName === 'book') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      if (attrs.code) {
        sequenceBookNumber++
        const matched = matchBook(attrs.code, languageTag)
        currentBookNum = matched ? matched.number : sequenceBookNumber
        currentBookName = matched ? matched.name : attrs.code
        currentChapter = 0
      }
      continue
    }

    if (tagName === 'chapter') {
      const attrs = parseXmlAttributes(attrStr)
      if (attrs.eid) {
        flushVerse()
        continue
      }
      if (attrs.number) {
        flushVerse()
        currentChapter = parseInt(attrs.number, 10) || 0
      }
      continue
    }

    if (tagName === 'verse') {
      const attrs = parseXmlAttributes(attrStr)
      if (attrs.eid && !attrs.number) {
        flushVerse()
        continue
      }
      if (attrs.number) {
        flushVerse()
        currentVerse = parseInt(attrs.number, 10) || 0
        inVerse = currentVerse > 0
        verseBuf = ''
        skipDepth = 0
      }
      continue
    }

    if (inVerse && !isSelfClose && skipTags.has(tagName)) {
      skipDepth++
    }
  }
  flushVerse()
  return verses
}

/**
 * USFX parser: `<usfx><book id="GEN"><c id="1"/><v id="1"/>text<ve/></book></usfx>`
 */
export function parseUsfx(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false
  let sequenceBookNumber = 0
  let skipDepth = 0
  const skipTags = new Set(['f', 'x', 'h', 'toc'])

  const flushVerse = (): void => {
    if (!inVerse) return
    const text = cleanInlineXml(verseBuf, ['f', 'x', 'note'])
    if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
      verses.push({
        bookNumber: currentBookNum,
        bookName: currentBookName,
        chapter: currentChapter,
        verse: currentVerse,
        text
      })
    }
    inVerse = false
    verseBuf = ''
  }

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse && skipDepth === 0) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && skipDepth === 0 && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const commentEnd = xmlContent.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? len : commentEnd + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (skipTags.has(tagName) && skipDepth > 0) skipDepth--
      else if (tagName === 'book' || tagName === 'v') flushVerse()
      continue
    }

    if (tagName === 'book') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      if (attrs.id) {
        sequenceBookNumber++
        const matched = matchBook(attrs.id, languageTag)
        currentBookNum = matched ? matched.number : sequenceBookNumber
        currentBookName = matched ? matched.name : attrs.id
        currentChapter = 0
      }
      continue
    }

    if (tagName === 'c') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      currentChapter = parseInt(attrs.id ?? attrs.number ?? '0', 10) || 0
      continue
    }

    if (tagName === 'v') {
      flushVerse()
      const attrs = parseXmlAttributes(attrStr)
      currentVerse = parseInt(attrs.id ?? attrs.number ?? '0', 10) || 0
      inVerse = currentVerse > 0
      verseBuf = ''
      skipDepth = 0
      continue
    }

    if (tagName === 've') {
      flushVerse()
      continue
    }

    if (inVerse && !isSelfClose && skipTags.has(tagName)) {
      skipDepth++
    }
  }
  flushVerse()
  return verses
}

/**
 * ThML parser supporting `<verse>` / `<scripCom>` / `osisID` / `<div class="book">` divisions.
 */
export function parseThml(xmlContent: string, languageTag: string): ParsedVerse[] {
  const verses: ParsedVerse[] = []
  let currentBookNum = 0
  let currentBookName = ''
  let currentChapter = 0
  let currentVerse = 0
  let verseBuf = ''
  let inVerse = false
  let sequenceBookNumber = 0
  let skipDepth = 0
  const skipTags = new Set(['note', 'scripref', 'scripture', 'title'])

  const flushVerse = (): void => {
    if (!inVerse) return
    const text = cleanInlineXml(verseBuf, ['note', 'scripref'])
    if (currentBookNum > 0 && currentChapter > 0 && currentVerse > 0 && text) {
      verses.push({
        bookNumber: currentBookNum,
        bookName: currentBookName,
        chapter: currentChapter,
        verse: currentVerse,
        text
      })
    }
    inVerse = false
    verseBuf = ''
  }

  let i = 0
  const len = xmlContent.length
  while (i < len) {
    const lt = xmlContent.indexOf('<', i)
    if (lt === -1) {
      if (inVerse && skipDepth === 0) verseBuf += xmlContent.slice(i)
      break
    }
    if (inVerse && skipDepth === 0 && lt > i) {
      verseBuf += xmlContent.slice(i, lt)
    }
    if (xmlContent.startsWith('<!--', lt)) {
      const end = xmlContent.indexOf('-->', lt + 4)
      i = end === -1 ? len : end + 3
      continue
    }
    const gt = xmlContent.indexOf('>', lt + 1)
    if (gt === -1) break
    const rawTag = xmlContent.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue

    const isClose = rawTag.startsWith('/')
    const isSelfClose = rawTag.endsWith('/')
    const body = isClose
      ? rawTag.slice(1).trim()
      : isSelfClose
        ? rawTag.slice(0, -1).trim()
        : rawTag
    const spIdx = body.search(/\s/)
    const tagName = (spIdx === -1 ? body : body.slice(0, spIdx)).toLowerCase()
    const attrStr = spIdx === -1 ? '' : body.slice(spIdx + 1)

    if (isClose) {
      if (skipTags.has(tagName) && skipDepth > 0) skipDepth--
      else if (tagName === 'verse' || tagName === 'p') flushVerse()
      continue
    }

    if (tagName === 'div' || tagName === 'div1' || tagName === 'div2') {
      const attrs = parseXmlAttributes(attrStr)
      const cls = (attrs.class ?? attrs.type ?? '').toLowerCase()
      const ref = attrs.title ?? attrs.id ?? attrs.osisid ?? ''
      if (cls.includes('book') && ref) {
        flushVerse()
        sequenceBookNumber++
        const matched = matchBook(ref, languageTag)
        currentBookNum = matched ? matched.number : sequenceBookNumber
        currentBookName = matched ? matched.name : ref
        currentChapter = 0
      } else if (cls.includes('chapter')) {
        flushVerse()
        const num = parseInt((attrs.n ?? attrs.id ?? ref).replace(/\D+/g, ''), 10) || 0
        if (num > 0) currentChapter = num
      }
      continue
    }

    if (tagName === 'scripcom' || tagName === 'verse') {
      const attrs = parseXmlAttributes(attrStr)
      const osisRef = attrs.osisref ?? attrs.osisid ?? attrs.passage ?? ''
      if (osisRef) {
        const parsed = parseOsisVerseId(osisRef)
        if (parsed) {
          flushVerse()
          const matched = matchBook(parsed.book, languageTag)
          if (matched) {
            currentBookNum = matched.number
            currentBookName = matched.name
          }
          currentChapter = parsed.chapter
          currentVerse = parsed.verse
          inVerse = true
          verseBuf = ''
          skipDepth = 0
          continue
        }
        const passageMatch = /^(.+?)\s+(\d+):(\d+)/.exec(osisRef.trim())
        if (passageMatch) {
          flushVerse()
          const matched = matchBook(passageMatch[1]!, languageTag)
          if (matched) {
            currentBookNum = matched.number
            currentBookName = matched.name
          }
          currentChapter = parseInt(passageMatch[2]!, 10) || 0
          currentVerse = parseInt(passageMatch[3]!, 10) || 0
          inVerse = currentVerse > 0
          verseBuf = ''
          skipDepth = 0
          continue
        }
      }
      if (attrs.n || attrs.number) {
        flushVerse()
        currentVerse = parseInt(attrs.n ?? attrs.number ?? '0', 10) || 0
        inVerse = currentVerse > 0
        verseBuf = ''
        skipDepth = 0
      }
      continue
    }

    if (inVerse && !isSelfClose && skipTags.has(tagName)) {
      skipDepth++
    }
  }
  flushVerse()
  return verses
}
