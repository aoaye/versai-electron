import { resolveAliasLanguageTag } from '../shared/bookAliasNormalization'
import { parseJsonBible } from './bibleParsers/jsonParser'
import {
  BIBLE_INSTALL_EXTENSIONS,
  MAX_RAW_BIBLE_BYTES,
  decodeHtmlEntities,
  dedupeAndSortVerses,
  detectLanguageDisplay,
  detectLanguageTag,
  detectXmlTranslationAbbreviation,
  detectXmlTranslationName,
  matchBook,
  stripBomAndNormalize,
  type MatchedBook,
  type ParsedBible,
  type ParsedVerse
} from './bibleParsers/shared'
import { parseTabularBible } from './bibleParsers/tabularParser'
import { parseMarkdown, parseUsfm, parseVpl } from './bibleParsers/textParsers'
import {
  parseBeblia,
  parseOpenSong,
  parseOsis,
  parseThml,
  parseUsfx,
  parseUsx,
  parseZefania
} from './bibleParsers/xmlParsers'
import { isZipMagic, parseBibleZip } from './bibleParsers/zipBundle'

export {
  BIBLE_INSTALL_EXTENSIONS,
  MAX_RAW_BIBLE_BYTES,
  decodeHtmlEntities,
  matchBook,
  type MatchedBook,
  type ParsedBible,
  type ParsedVerse
}

function finalizeParsedBible(parsed: ParsedBible, fallbackAbbrev: string): ParsedBible {
  const verses = dedupeAndSortVerses(parsed.verses)
  if (verses.length === 0) {
    throw new Error(
      'No verses could be parsed from the file. Please ensure the file is a valid, supported Bible format and contains readable scripture content.'
    )
  }
  return {
    ...parsed,
    verses,
    translationAbbreviation: parsed.translationAbbreviation || fallbackAbbrev
  }
}

function looksLikeTabular(content: string, fileName: string): boolean {
  if (/\.(?:csv|tsv)$/i.test(fileName)) return true
  const lines = content
    .split('\n')
    .slice(0, 6)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return false
  const tabRows = lines.filter((l) => l.split('\t').length >= 4).length
  if (tabRows >= Math.min(2, lines.length)) return true
  const csvRows = lines.filter((l) => l.split(',').length >= 4).length
  return csvRows >= 2 && !lines[0]!.startsWith('<')
}

function looksLikeMarkdown(content: string, fileName: string): boolean {
  if (/\.md$/i.test(fileName)) return true
  return /^#\s+.+$/m.test(content) && /^##\s+(?:chapter\s+)?\d+\b/im.test(content)
}

function looksLikeVpl(content: string): boolean {
  const lines = content
    .split('\n')
    .slice(0, 10)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
  return lines.some((l) => /^.+\s+\d+:\d+[\s\t]+.+$/.test(l))
}

/**
 * Detects format and parses a Bible file content string (UTF-8 BOM safe).
 */
export function parseBibleFile(content: string, fileName: string): ParsedBible {
  if (Buffer.byteLength(content, 'utf-8') > MAX_RAW_BIBLE_BYTES) {
    throw new Error(`Bible file exceeds maximum supported size (${MAX_RAW_BIBLE_BYTES} bytes).`)
  }
  const normalized = stripBomAndNormalize(content)
  const trimmed = normalized.trim()
  if (!trimmed) {
    throw new Error('Bible file content is empty')
  }

  const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
  const head = trimmed.slice(0, 4096)
  let parsed: ParsedBible

  // 1. JSON / FreeShow `.fsb`
  if (/\.(?:json|fsb)$/i.test(fileName) || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    parsed = parseJsonBible(trimmed, fileNameWithoutExt)
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  // 2. XML Formats
  if (/<osisText\b/i.test(head) || /<osis\b/i.test(head)) {
    const rawTag = detectLanguageTag(trimmed)
    const languageTag = resolveAliasLanguageTag(rawTag)
    parsed = {
      translationName: detectXmlTranslationName(trimmed, fileNameWithoutExt),
      translationAbbreviation: detectXmlTranslationAbbreviation(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed, rawTag),
      languageTag: rawTag,
      verses: parseOsis(trimmed, languageTag)
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }
  if (/<usx\b/i.test(head)) {
    const rawTag = detectLanguageTag(trimmed)
    const languageTag = resolveAliasLanguageTag(rawTag)
    parsed = {
      translationName: detectXmlTranslationName(trimmed, fileNameWithoutExt),
      translationAbbreviation: detectXmlTranslationAbbreviation(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed, rawTag),
      languageTag: rawTag,
      verses: parseUsx(trimmed, languageTag)
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }
  if (/<usfx\b/i.test(head)) {
    const rawTag = detectLanguageTag(trimmed)
    const languageTag = resolveAliasLanguageTag(rawTag)
    parsed = {
      translationName: detectXmlTranslationName(trimmed, fileNameWithoutExt),
      translationAbbreviation: detectXmlTranslationAbbreviation(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed, rawTag),
      languageTag: rawTag,
      verses: parseUsfx(trimmed, languageTag)
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }
  if (/<thml\b/i.test(head)) {
    const rawTag = detectLanguageTag(trimmed)
    const languageTag = resolveAliasLanguageTag(rawTag)
    parsed = {
      translationName: detectXmlTranslationName(trimmed, fileNameWithoutExt),
      translationAbbreviation: detectXmlTranslationAbbreviation(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed, rawTag),
      languageTag: rawTag,
      verses: parseThml(trimmed, languageTag)
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }
  if (/<xmlbible\b/i.test(head) || /<biblebook\b/i.test(head)) {
    const rawTag = detectLanguageTag(trimmed)
    const languageTag = resolveAliasLanguageTag(rawTag)
    parsed = {
      translationName: detectXmlTranslationName(trimmed, fileNameWithoutExt),
      translationAbbreviation: detectXmlTranslationAbbreviation(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed, rawTag),
      languageTag: rawTag,
      verses: parseZefania(trimmed, languageTag)
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }
  if (/<bible\b/i.test(head)) {
    const rawTag = detectLanguageTag(trimmed)
    const languageTag = resolveAliasLanguageTag(rawTag)
    // Disambiguate Beblia/Holy-Bible-XML (<book>/<chapter>/<verse>) from OpenSong (<b>/<c>/<v>).
    const isBeblia = /<(?:book|chapter|verse)\b/i.test(trimmed)
    parsed = {
      translationName: detectXmlTranslationName(trimmed, fileNameWithoutExt),
      translationAbbreviation: detectXmlTranslationAbbreviation(trimmed, fileNameWithoutExt),
      language: detectLanguageDisplay(trimmed, rawTag),
      languageTag: rawTag,
      verses: isBeblia ? parseBeblia(trimmed, languageTag) : parseOpenSong(trimmed, languageTag)
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  // 3. USFM / SFM
  if (/\.(?:usfm|sfm)$/i.test(fileName) || /(?:^|\n)\\(?:id|c|v)\s+/.test(trimmed)) {
    parsed = {
      translationName: fileNameWithoutExt,
      translationAbbreviation: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseUsfm(trimmed, 'en')
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  // 4. Markdown (check before tabular so prose commas never misroute `.md` files)
  if (looksLikeMarkdown(trimmed, fileName)) {
    parsed = {
      translationName: fileNameWithoutExt,
      translationAbbreviation: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseMarkdown(trimmed, 'en')
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  // 5. Explicit CSV / TSV files
  if (/\.(?:csv|tsv)$/i.test(fileName)) {
    parsed = {
      translationName: fileNameWithoutExt,
      translationAbbreviation: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseTabularBible(trimmed, fileName, 'en')
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  // 6. Verse-Per-Line (VPL) `.txt` (check before loose comma-counting so prose commas don't steal VPL)
  if (looksLikeVpl(trimmed)) {
    parsed = {
      translationName: fileNameWithoutExt,
      translationAbbreviation: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseVpl(trimmed, 'en')
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  // 7. Auto-detected tabular (`.txt` CSV/TSV without extension hint)
  if (looksLikeTabular(trimmed, fileName)) {
    parsed = {
      translationName: fileNameWithoutExt,
      translationAbbreviation: fileNameWithoutExt,
      language: 'English',
      languageTag: null,
      verses: parseTabularBible(trimmed, fileName, 'en')
    }
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }

  throw new Error('Unsupported Bible translation file format.')
}

/**
 * Parse a raw Bible file Buffer (handles binary `.zip` multi-file bundles without UTF-8 corruption).
 */
export function parseBibleBuffer(buffer: Buffer, fileName: string): ParsedBible {
  if (buffer.length > MAX_RAW_BIBLE_BYTES) {
    throw new Error(`Bible file exceeds maximum supported size (${MAX_RAW_BIBLE_BYTES} bytes).`)
  }
  if (/\.zip$/i.test(fileName) || isZipMagic(buffer)) {
    const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
    const parsed = parseBibleZip(buffer, fileName, parseBibleFile)
    return finalizeParsedBible(parsed, fileNameWithoutExt)
  }
  return parseBibleFile(buffer.toString('utf-8'), fileName)
}
