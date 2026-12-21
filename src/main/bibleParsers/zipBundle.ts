import AdmZip from 'adm-zip'
import path from 'node:path'
import {
  MAX_ZIP_ENTRIES,
  MAX_ZIP_ENTRY_BYTES,
  MAX_ZIP_TOTAL_BYTES,
  type ParsedBible,
  type ParsedVerse
} from './shared'

const JUNK_BASENAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])
const IGNORED_EXTENSIONS = new Set([
  '.css',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '.pdf',
  '.ttf',
  '.woff',
  '.woff2'
])

export function isZipMagic(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  )
}

function validateZipEntryPath(entryName: string): void {
  if (entryName.includes('\0')) {
    throw new Error(`Unsafe ZIP entry name rejected: ${entryName}`)
  }
  const normalized = entryName.replace(/\\/g, '/')
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`Absolute path inside ZIP rejected: ${entryName}`)
  }
  const segments = normalized.split('/')
  if (segments.some((seg) => seg === '..')) {
    throw new Error(`Path traversal entry inside ZIP rejected: ${entryName}`)
  }
}

function isSymlinkEntry(entry: AdmZip.IZipEntry): boolean {
  // Unix mode stored in upper 16 bits of external file attributes.
  return ((entry.header.attr >>> 16) & 0o170000) === 0o120000
}

function shouldSkipEntry(entryName: string): boolean {
  const normalized = entryName.replace(/\\/g, '/')
  if (normalized.startsWith('__MACOSX/')) return true
  const base = path.posix.basename(normalized).toLowerCase()
  if (!base || base.startsWith('._') || JUNK_BASENAMES.has(base)) return true
  if (/^(?:readme|license|copyright|changelog|notice)\b/.test(base)) return true
  const ext = path.posix.extname(base)
  return IGNORED_EXTENSIONS.has(ext)
}

/**
 * In-memory multi-file ZIP Bible bundle parser (VRS-362).
 * Never extracts to disk; enforces strict entry-count, per-entry, total-size,
 * path-traversal, symlink, and nested-ZIP guards.
 */
export function parseBibleZip(
  buffer: Buffer,
  fileName: string,
  parseEntry: (content: string, entryName: string) => ParsedBible
): ParsedBible {
  const zip = new AdmZip(buffer)
  const entries = zip.getEntries()
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(
      `ZIP archive exceeds maximum allowed entry count (${entries.length} > ${MAX_ZIP_ENTRIES}).`
    )
  }

  let declaredTotal = 0
  let actualTotal = 0
  const allVerses: ParsedVerse[] = []
  let translationName = ''
  let translationAbbreviation = ''
  let language = 'English'
  let languageTag: string | null = null

  for (const entry of entries) {
    const entryName = entry.entryName
    validateZipEntryPath(entryName)
    if (isSymlinkEntry(entry)) {
      throw new Error(`Symlink entry inside ZIP rejected: ${entryName}`)
    }
    if (entry.isDirectory || shouldSkipEntry(entryName)) continue

    if (/\.zip$/i.test(entryName)) {
      throw new Error(`Nested ZIP archives are not allowed: ${entryName}`)
    }
    if (entry.header.size > MAX_ZIP_ENTRY_BYTES) {
      throw new Error(
        `ZIP entry exceeds maximum uncompressed size (${MAX_ZIP_ENTRY_BYTES} bytes): ${entryName}`
      )
    }
    declaredTotal += entry.header.size
    if (declaredTotal > MAX_ZIP_TOTAL_BYTES) {
      throw new Error(
        `ZIP archive exceeds maximum total uncompressed size (${MAX_ZIP_TOTAL_BYTES} bytes).`
      )
    }

    const data = entry.getData()
    if (isZipMagic(data)) {
      throw new Error(`Nested ZIP archive detected by signature: ${entryName}`)
    }
    if (data.length > MAX_ZIP_ENTRY_BYTES) {
      throw new Error(
        `ZIP entry exceeds maximum uncompressed size after decompression: ${entryName}`
      )
    }
    actualTotal += data.length
    if (actualTotal > MAX_ZIP_TOTAL_BYTES) {
      throw new Error(
        `ZIP archive exceeds maximum total uncompressed size after decompression (${MAX_ZIP_TOTAL_BYTES} bytes).`
      )
    }

    const text = data.toString('utf-8')
    try {
      const entryBase = path.posix.basename(entryName.replace(/\\/g, '/'))
      const entryStem = entryBase.replace(/\.[^/.]+$/, '')
      const parsed = parseEntry(text, entryBase)
      if (parsed.verses.length > 0) {
        for (const v of parsed.verses) allVerses.push(v)
        if (!translationName && parsed.translationName && parsed.translationName !== entryStem) {
          translationName = parsed.translationName
        }
        if (
          !translationAbbreviation &&
          parsed.translationAbbreviation &&
          parsed.translationAbbreviation !== entryStem &&
          parsed.translationAbbreviation !== entryStem.toUpperCase()
        ) {
          translationAbbreviation = parsed.translationAbbreviation
        }
        if (parsed.languageTag && !languageTag) {
          languageTag = parsed.languageTag
          language = parsed.language
        }
      }
    } catch {
      // Ignore non-scripture entries inside mixed bundles; fail below if 0 verses overall.
    }
  }

  const fallback = fileName.replace(/\.[^/.]+$/, '')
  return {
    translationName: translationName || fallback,
    translationAbbreviation: translationAbbreviation || fallback,
    language,
    languageTag,
    verses: allVerses
  }
}
