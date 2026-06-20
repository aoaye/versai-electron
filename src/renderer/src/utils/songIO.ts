import { SongWithTags } from '../../../shared/types'

export interface ParsedSong {
  title: string
  artist: string | null
  composer: string | null
  lyrics: string | null
  verseArrangement: string | null
  isFavorite: boolean
  tagNames: string[]
}

/**
 * Remove all HTML/XML tags from a string.
 */
function stripHtmlTags(str: string): string {
  return str.replace(/<[^>]*>/g, '')
}

/**
 * Main parser entry point. Detects content type and delegates to specific parser.
 */
export function parseImportedSong(content: string, fileName: string): ParsedSong[] {
  const trimmed = content.trim()
  if (!trimmed) return []

  const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '')

  // 1. JSON detection
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return parseJsonSong(trimmed)
    } catch {
      // Fallback if JSON parse failed
    }
  }

  // 2. XML detection (OpenLyrics or OpenSong)
  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<')) {
    try {
      const parser = new DOMParser()
      const xmlDoc = parser.parseFromString(trimmed, 'text/xml')
      const parserError = xmlDoc.getElementsByTagName('parsererror')
      if (parserError.length === 0) {
        if (xmlDoc.getElementsByTagName('song').length > 0) {
          const songElement = xmlDoc.getElementsByTagName('song')[0]
          const xmlns = songElement.getAttribute('xmlns') || ''
          if (
            xmlns.includes('openlyrics') ||
            xmlDoc.getElementsByTagName('properties').length > 0
          ) {
            return [parseOpenLyrics(xmlDoc)]
          } else {
            return [parseOpenSong(xmlDoc)]
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  // 3. ChordPro detection
  if (/\{[a-zA-Z_]+(?::.*?)?\}/.test(trimmed)) {
    return [parseChordPro(trimmed, fileNameWithoutExt)]
  }

  // 4. Default to flat text parser
  return [parseTxtSong(trimmed, fileNameWithoutExt)]
}

export function parseJsonSong(content: string): ParsedSong[] {
  const parsed = JSON.parse(content)
  const items = Array.isArray(parsed) ? parsed : [parsed]
  const result: ParsedSong[] = []

  for (const item of items) {
    if (!item || typeof item !== 'object') continue

    const title = typeof item.title === 'string' ? item.title.trim() : ''
    if (!title) {
      throw new Error('Song title is required in JSON')
    }

    const artist =
      typeof item.artist === 'string'
        ? item.artist.trim()
        : typeof item.author === 'string'
          ? item.author.trim()
          : null
    const composer = typeof item.composer === 'string' ? item.composer.trim() : null

    let lyrics = typeof item.lyrics === 'string' ? item.lyrics.trim() : null
    if (!lyrics) {
      const fallbackLyrics = item.text ?? item.content ?? item.body ?? item.chords ?? item.lyric
      if (typeof fallbackLyrics === 'string') {
        lyrics = fallbackLyrics.trim()
      }
    }

    let verseArrangement =
      typeof item.verseArrangement === 'string' ? item.verseArrangement.trim() : null
    if (!verseArrangement && typeof item.arrangement === 'string') {
      verseArrangement = item.arrangement.trim()
    }

    const isFavorite = typeof item.isFavorite === 'boolean' ? item.isFavorite : false

    let tagNames: string[] = []
    if (Array.isArray(item.tagNames)) {
      tagNames = item.tagNames.map((t: unknown) => String(t).trim()).filter(Boolean)
    } else if (Array.isArray(item.tags)) {
      tagNames = item.tags
        .map((t: unknown) => {
          if (t && typeof t === 'object' && 'name' in t) {
            return String((t as { name: unknown }).name).trim()
          }
          return String(t).trim()
        })
        .filter(Boolean)
    }

    result.push({
      title,
      artist,
      composer,
      lyrics,
      verseArrangement,
      isFavorite,
      tagNames
    })
  }

  return result
}

export function parseTxtSong(content: string, fileNameWithoutExt: string): ParsedSong {
  const lines = content.replace(/\r\n/g, '\n').split('\n')

  let title = fileNameWithoutExt
  let artist: string | null = null
  let composer: string | null = null
  let verseArrangement: string | null = null
  let tagNames: string[] = []

  let inHeaders = true
  const lyricLines: string[] = []

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (lyricLines.length > 0) {
        lyricLines.push(line)
      }
      continue
    }

    if (inHeaders) {
      const titleMatch = trimmed.match(/^Title:\s*(.*)$/i)
      const artistMatch = trimmed.match(/^Artist:\s*(.*)$/i)
      const composerMatch = trimmed.match(/^Composer:\s*(.*)$/i)
      const tagsMatch = trimmed.match(/^Tags:\s*(.*)$/i)
      const arrMatch = trimmed.match(
        /^(?:Arrangement|VerseArrangement|Verse Arrangement):\s*(.*)$/i
      )

      if (titleMatch) {
        title = titleMatch[1].trim() || title
      } else if (artistMatch) {
        artist = artistMatch[1].trim() || null
      } else if (composerMatch) {
        composer = composerMatch[1].trim() || null
      } else if (tagsMatch) {
        tagNames = tagsMatch[1]
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      } else if (arrMatch) {
        verseArrangement = arrMatch[1].trim() || null
      } else {
        inHeaders = false
        lyricLines.push(line)
      }
    } else {
      lyricLines.push(line)
    }
  }

  // Remove trailing blank lines in lyricLines
  while (lyricLines.length > 0 && !lyricLines[lyricLines.length - 1].trim()) {
    lyricLines.pop()
  }

  return {
    title,
    artist,
    composer,
    lyrics: lyricLines.join('\n').trim() || null,
    verseArrangement,
    isFavorite: false,
    tagNames
  }
}

export function parseChordPro(content: string, fileNameWithoutExt: string): ParsedSong {
  const lines = content.replace(/\r\n/g, '\n').split('\n')

  let title = fileNameWithoutExt
  let artist: string | null = null
  let composer: string | null = null
  const tagNames: string[] = []

  const lyricLines: string[] = []

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (lyricLines.length > 0) {
        lyricLines.push(line)
      }
      continue
    }

    // Directives matching {key: value} or {key}
    const directiveMatch = trimmed.match(/^\{([a-zA-Z_]+)(?::\s*(.*))?\}$/)
    if (directiveMatch) {
      const key = directiveMatch[1].toLowerCase()
      const val = directiveMatch[2]?.trim() || ''

      if (key === 'title' || key === 't') {
        title = val || title
      } else if (key === 'artist' || key === 'a' || key === 'author') {
        artist = val || null
      } else if (key === 'composer' || key === 'c') {
        composer = val || null
      } else if (key === 'key' || key === 'k') {
        if (val) tagNames.push(`Key: ${val}`)
      } else if (key === 'start_of_chorus' || key === 'soc') {
        lyricLines.push('[chorus]')
      } else if (key === 'start_of_verse' || key === 'sov') {
        lyricLines.push('[verse]')
      } else if (key === 'start_of_bridge' || key === 'sob') {
        lyricLines.push('[bridge]')
      } else if (key === 'start_of_tag' || key === 'sot') {
        lyricLines.push('[tag]')
      } else if (
        key === 'end_of_chorus' ||
        key === 'eoc' ||
        key === 'end_of_verse' ||
        key === 'eov' ||
        key === 'end_of_bridge' ||
        key === 'eob' ||
        key === 'end_of_tag' ||
        key === 'eot'
      ) {
        if (lyricLines.length > 0 && lyricLines[lyricLines.length - 1] !== '') {
          lyricLines.push('')
        }
      }
    } else {
      const stripped = line.replace(/\[.*?\]/g, '').trimRight()
      lyricLines.push(stripped)
    }
  }

  while (lyricLines.length > 0 && !lyricLines[lyricLines.length - 1].trim()) {
    lyricLines.pop()
  }

  return {
    title,
    artist,
    composer,
    lyrics: lyricLines.join('\n').trim() || null,
    verseArrangement: null,
    isFavorite: false,
    tagNames
  }
}

export function parseOpenSong(xmlDoc: Document): ParsedSong {
  const getTagValue = (tagName: string): string | null => {
    const elements = xmlDoc.getElementsByTagName(tagName)
    return elements.length > 0 ? elements[0].textContent?.trim() || null : null
  }

  const title = getTagValue('title') || 'Untitled OpenSong'
  const artist = getTagValue('author') || getTagValue('artist') || null
  const composer = getTagValue('composer') || null
  const theme = getTagValue('theme') || ''
  const tagNames = theme
    ? theme
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : []

  const rawLyrics = getTagValue('lyrics') || ''
  const lines = rawLyrics.replace(/\r\n/g, '\n').split('\n')
  const lyricLines: string[] = []

  const sectionMap: Record<string, string> = {
    v: '[verse]',
    c: '[chorus]',
    b: '[bridge]',
    t: '[tag]',
    o: '[outro]'
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (lyricLines.length > 0) {
        lyricLines.push(line)
      }
      continue
    }

    if (trimmed.startsWith('.')) {
      continue
    }

    const sectionMatch = trimmed.match(/^\[([VvCcBbTtOo])\d*?\]$/)
    if (sectionMatch) {
      const typeChar = sectionMatch[1].toLowerCase()
      const mapped = sectionMap[typeChar] || '[verse]'
      lyricLines.push(mapped)
    } else {
      lyricLines.push(line.trim())
    }
  }

  while (lyricLines.length > 0 && !lyricLines[lyricLines.length - 1].trim()) {
    lyricLines.pop()
  }

  return {
    title,
    artist,
    composer,
    lyrics: lyricLines.join('\n').trim() || null,
    verseArrangement: null,
    isFavorite: false,
    tagNames
  }
}

export function parseOpenLyrics(xmlDoc: Document): ParsedSong {
  const getTagValue = (parent: Element | Document, tagName: string): string | null => {
    const elements = parent.getElementsByTagName(tagName)
    return elements.length > 0 ? elements[0].textContent?.trim() || null : null
  }

  const titlesContainer = xmlDoc.getElementsByTagName('titles')[0]
  let title = 'Untitled OpenLyrics'
  if (titlesContainer) {
    title = getTagValue(titlesContainer, 'title') || title
  }

  const authorsContainer = xmlDoc.getElementsByTagName('authors')[0]
  let artist: string | null = null
  if (authorsContainer) {
    artist = getTagValue(authorsContainer, 'author') || null
  }

  const themesContainer = xmlDoc.getElementsByTagName('themes')[0]
  const tagNames: string[] = []
  if (themesContainer) {
    const themeElements = themesContainer.getElementsByTagName('theme')
    for (let i = 0; i < themeElements.length; i++) {
      const themeVal = themeElements[i].textContent?.trim()
      if (themeVal) tagNames.push(themeVal)
    }
  }

  const lyricsContainer = xmlDoc.getElementsByTagName('lyrics')[0]
  const lyricLines: string[] = []

  const sectionMap: Record<string, string> = {
    v: '[verse]',
    c: '[chorus]',
    b: '[bridge]',
    t: '[tag]',
    o: '[outro]'
  }

  if (lyricsContainer) {
    const verses = lyricsContainer.getElementsByTagName('verse')
    for (let i = 0; i < verses.length; i++) {
      const verse = verses[i]
      const nameAttr = verse.getAttribute('name') || 'v1'
      const typeChar = nameAttr.charAt(0).toLowerCase()
      const sectionTag = sectionMap[typeChar] || '[verse]'

      if (lyricLines.length > 0) {
        lyricLines.push('')
      }
      lyricLines.push(sectionTag)

      const lines = verse.getElementsByTagName('lines')
      for (let j = 0; j < lines.length; j++) {
        const lineElem = lines[j]
        let innerHTML = lineElem.innerHTML
        innerHTML = innerHTML.replace(/<br\s*\/?>/gi, '\n')
        const cleaned = stripHtmlTags(innerHTML)

        const sublines = cleaned.split('\n')
        for (const sub of sublines) {
          lyricLines.push(sub.trim())
        }
      }
    }
  }

  return {
    title,
    artist,
    composer: null,
    lyrics: lyricLines.join('\n').trim() || null,
    verseArrangement: null,
    isFavorite: false,
    tagNames
  }
}

export function serializeSongToTxt(song: SongWithTags): string {
  const headers: string[] = []
  headers.push(`Title: ${song.title}`)
  if (song.artist) {
    headers.push(`Artist: ${song.artist}`)
  }
  if (song.composer) {
    headers.push(`Composer: ${song.composer}`)
  }
  if (song.tags && song.tags.length > 0) {
    const tagNames = song.tags.map((t) => t.name).join(', ')
    headers.push(`Tags: ${tagNames}`)
  }
  if (song.verseArrangement) {
    headers.push(`Arrangement: ${song.verseArrangement}`)
  }

  const headerSection = headers.join('\n')
  const lyricsSection = song.lyrics || ''

  return `${headerSection}\n\n${lyricsSection}`.trim()
}

export function serializeSongToJson(song: SongWithTags): string {
  const exportObject = {
    title: song.title,
    artist: song.artist,
    composer: song.composer,
    lyrics: song.lyrics,
    verseArrangement: song.verseArrangement,
    isFavorite: song.isFavorite,
    tagNames: song.tags.map((t) => t.name)
  }
  return JSON.stringify(exportObject, null, 2)
}
