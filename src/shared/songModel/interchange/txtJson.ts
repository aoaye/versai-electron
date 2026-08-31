import { parseLyricsIntoSections } from '../../lyrics/parseLyricsIntoSections'
import type {
  ExportDegradationItem,
  ExportSongInput,
  ImportCapabilityReport,
  ImportReportItem,
  ImportedSong,
  SongExportAdapter,
  SongExportResult,
  SongImportAdapter,
  SongImportResult
} from './types'
import { buildStructureFromInterchange, type ParsedInterchangeSection } from './structureBuild'
import type { PersistedSongStructure, SongVersionMeta } from '../types'
import { projectFlatFromStructure } from '../applySongEditorCommand'

interface Buckets {
  retained: ImportReportItem[]
  normalized: ImportReportItem[]
  unsupported: ImportReportItem[]
  discarded: ImportReportItem[]
  items: ImportReportItem[]
}

function newBuckets(): Buckets {
  return { retained: [], normalized: [], unsupported: [], discarded: [], items: [] }
}

function addReport(b: Buckets, item: ImportReportItem): void {
  b[item.status].push(item)
  b.items.push(item)
}

function sectionsFromFlatLyrics(lyrics: string): ParsedInterchangeSection[] {
  const parsed = parseLyricsIntoSections(lyrics)
  return parsed.map((s) => ({
    type: s.type,
    // Preserve empty labels for unlabeled intro sections so arrangement projection stays null.
    label: s.label,
    lines: s.content.split('\n').map((displayText) => ({ displayText, chords: [] }))
  }))
}

export const txtAdapter: SongImportAdapter & SongExportAdapter = {
  format: 'txt',
  extensions: ['txt'],
  import({ content, fileName }): SongImportResult {
    const buckets = newBuckets()
    const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '')

    const lines = content.replace(/\r\n/g, '\n').split('\n')
    let title = fileNameWithoutExt
    let artist: string | null = null
    let composer: string | null = null
    let verseArrangement: string | null = null
    let tagNames: string[] = []
    let inHeaders = true
    const lyricLines: string[] = []

    for (const rawLine of lines) {
      const trimmed = rawLine.trim()
      if (!trimmed) {
        if (lyricLines.length > 0) lyricLines.push(rawLine)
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
          continue
        }
        if (artistMatch) {
          artist = artistMatch[1].trim() || null
          continue
        }
        if (composerMatch) {
          composer = composerMatch[1].trim() || null
          continue
        }
        if (tagsMatch) {
          tagNames = tagsMatch[1]
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
          continue
        }
        if (arrMatch) {
          verseArrangement = arrMatch[1].trim() || null
          continue
        }
        inHeaders = false
        lyricLines.push(rawLine)
      } else {
        lyricLines.push(rawLine)
      }
    }

    while (lyricLines.length > 0 && !lyricLines[lyricLines.length - 1].trim()) {
      lyricLines.pop()
    }

    const joined = lyricLines.join('\n')
    const sections = sectionsFromFlatLyrics(joined)
    addReport(buckets, {
      field: 'flat text lyrics',
      status: 'retained',
      reason: 'Text imported without inventing chords'
    })

    const structure = buildStructureFromInterchange({ sections })
    // TXT: preserve raw input as the projected tip so lyrics/arrangement round-trip verbatim
    // (structure remains for future authoring; VRS-172 chord anchors stay empty).
    const projectedLyrics = joined.trim() || null
    structure.version.projectedLyrics = projectedLyrics
    structure.version.projectedVerseArrangement = verseArrangement

    const report: ImportCapabilityReport = {
      format: 'txt',
      sourceFileName: fileName,
      ...buckets
    }

    return {
      songs: [
        {
          title,
          artist,
          composer,
          isFavorite: false,
          tagNames,
          structure,
          projectedLyrics,
          projectedVerseArrangement: verseArrangement,
          meta: structure.version.meta
        }
      ],
      report
    }
  },
  export(input: ExportSongInput): SongExportResult {
    const degradations: ExportDegradationItem[] = []
    if (input.structure.chords.length > 0) {
      degradations.push({
        feature: 'chord anchors',
        reason: 'TXT export drops chord anchors; only flat lyrics are emitted'
      })
    }
    const meta = input.structure.version.meta
    if (meta.originalKey || meta.tempoBpm !== null || meta.timeSignature) {
      degradations.push({
        feature: 'music meta',
        reason: 'TXT export cannot preserve key/tempo/time signature'
      })
    }
    const headers: string[] = []
    headers.push(`Title: ${input.title}`)
    if (input.artist) headers.push(`Artist: ${input.artist}`)
    if (input.composer) headers.push(`Composer: ${input.composer}`)
    if (input.tagNames && input.tagNames.length > 0)
      headers.push(`Tags: ${input.tagNames.join(', ')}`)
    if (input.projectedVerseArrangement)
      headers.push(`Arrangement: ${input.projectedVerseArrangement}`)
    const body =
      input.projectedLyrics ?? projectFlatFromStructure(input.structure).projectedLyrics ?? ''
    const content = `${headers.join('\n')}\n\n${body}`.trim() + '\n'
    return { content, report: { format: 'txt', items: degradations } }
  }
}

interface JsonSongItem {
  title?: unknown
  artist?: unknown
  author?: unknown
  composer?: unknown
  lyrics?: unknown
  text?: unknown
  content?: unknown
  body?: unknown
  chords?: unknown
  lyric?: unknown
  verseArrangement?: unknown
  arrangement?: unknown
  isFavorite?: unknown
  tagNames?: unknown
  tags?: unknown
  key?: unknown
  originalKey?: unknown
  defaultKey?: unknown
  tempoBpm?: unknown
  tempo?: unknown
  timeSignature?: unknown
  structure?: unknown
}

/**
 * Structured JSON schema recognized on import when the object exposes a top-level `structure` field
 * that already conforms to PersistedSongStructure. This lets exports from VRS-172 round-trip
 * without lossy re-parse of projected lyrics.
 */
function tryStructuredJson(item: JsonSongItem, buckets: Buckets): ImportedSong | null {
  const structure = item.structure as PersistedSongStructure | undefined
  if (
    !structure ||
    typeof structure !== 'object' ||
    !Array.isArray(structure.definitions) ||
    !Array.isArray(structure.lines) ||
    !Array.isArray(structure.arrangements)
  ) {
    return null
  }
  addReport(buckets, {
    field: 'structure field',
    status: 'retained',
    reason: 'Structured JSON round-trip'
  })
  const title = typeof item.title === 'string' ? item.title.trim() : 'Untitled'
  const artist = typeof item.artist === 'string' ? item.artist.trim() : null
  const composer = typeof item.composer === 'string' ? item.composer.trim() : null
  const isFavorite = typeof item.isFavorite === 'boolean' ? item.isFavorite : false
  let tagNames: string[] = []
  if (Array.isArray(item.tagNames))
    tagNames = item.tagNames.map((t) => String(t).trim()).filter(Boolean)
  else if (Array.isArray(item.tags))
    tagNames = item.tags
      .map((t) =>
        t && typeof t === 'object' && 'name' in t
          ? String((t as { name: unknown }).name).trim()
          : String(t).trim()
      )
      .filter(Boolean)
  const flat = projectFlatFromStructure(structure)
  return {
    title,
    artist,
    composer,
    isFavorite,
    tagNames,
    structure,
    projectedLyrics: flat.projectedLyrics,
    projectedVerseArrangement: flat.projectedVerseArrangement,
    meta: structure.version.meta
  }
}

export const jsonAdapter: SongImportAdapter & SongExportAdapter = {
  format: 'json',
  extensions: ['json'],
  import({ content, fileName }): SongImportResult {
    const buckets = newBuckets()
    let parsed: unknown
    try {
      parsed = JSON.parse(content)
    } catch (err) {
      throw new Error(`JSON parse failed: ${(err as Error).message}`)
    }
    const items = Array.isArray(parsed) ? parsed : [parsed]
    const songs: ImportedSong[] = []
    for (const item of items) {
      if (!item || typeof item !== 'object') continue
      const jsonItem = item as JsonSongItem

      const structured = tryStructuredJson(jsonItem, buckets)
      if (structured) {
        if (!structured.title || structured.title.trim() === '') {
          throw new Error('Song title is required in JSON')
        }
        songs.push(structured)
        continue
      }

      const title = typeof jsonItem.title === 'string' ? jsonItem.title.trim() : ''
      if (!title) throw new Error('Song title is required in JSON')
      const artist =
        typeof jsonItem.artist === 'string'
          ? jsonItem.artist.trim()
          : typeof jsonItem.author === 'string'
            ? jsonItem.author.trim()
            : null
      const composer = typeof jsonItem.composer === 'string' ? jsonItem.composer.trim() : null

      let lyrics = typeof jsonItem.lyrics === 'string' ? jsonItem.lyrics.trim() : null
      if (!lyrics) {
        const fallback =
          (typeof jsonItem.text === 'string' && jsonItem.text) ||
          (typeof jsonItem.content === 'string' && jsonItem.content) ||
          (typeof jsonItem.body === 'string' && jsonItem.body) ||
          (typeof jsonItem.chords === 'string' && jsonItem.chords) ||
          (typeof jsonItem.lyric === 'string' && jsonItem.lyric)
        if (typeof fallback === 'string') lyrics = fallback.trim()
      }
      let verseArrangement: string | null = null
      if (typeof jsonItem.verseArrangement === 'string')
        verseArrangement = jsonItem.verseArrangement.trim() || null
      if (!verseArrangement && typeof jsonItem.arrangement === 'string')
        verseArrangement = jsonItem.arrangement.trim() || null

      const isFavorite = typeof jsonItem.isFavorite === 'boolean' ? jsonItem.isFavorite : false

      let tagNames: string[] = []
      if (Array.isArray(jsonItem.tagNames))
        tagNames = jsonItem.tagNames.map((t) => String(t).trim()).filter(Boolean)
      else if (Array.isArray(jsonItem.tags))
        tagNames = jsonItem.tags
          .map((t) =>
            t && typeof t === 'object' && 'name' in t
              ? String((t as { name: unknown }).name).trim()
              : String(t).trim()
          )
          .filter(Boolean)

      // Optional music meta on top-level.
      const rawKey =
        typeof jsonItem.originalKey === 'string'
          ? jsonItem.originalKey.trim()
          : typeof jsonItem.key === 'string'
            ? jsonItem.key.trim()
            : null
      const rawDefaultKey =
        typeof jsonItem.defaultKey === 'string' ? jsonItem.defaultKey.trim() : rawKey
      const rawTempo =
        typeof jsonItem.tempoBpm === 'number'
          ? jsonItem.tempoBpm
          : typeof jsonItem.tempo === 'number'
            ? jsonItem.tempo
            : typeof jsonItem.tempo === 'string' && !isNaN(Number(jsonItem.tempo))
              ? Number(jsonItem.tempo)
              : null
      const rawTimeSig =
        typeof jsonItem.timeSignature === 'string' ? jsonItem.timeSignature.trim() : null

      const meta: SongVersionMeta = {
        originalKey: rawKey || null,
        defaultKey: rawDefaultKey || rawKey || null,
        tempoBpm: rawTempo,
        timeSignature: rawTimeSig || null,
        label: null
      }

      const sections = lyrics ? sectionsFromFlatLyrics(lyrics) : []
      const structure = buildStructureFromInterchange({ sections, meta })
      // Plain JSON lyrics — carry the raw input as projected tip so callers see the exact string
      // they pushed in (no invented markers or arrangement codes).
      const projectedLyrics = lyrics || null
      structure.version.projectedLyrics = projectedLyrics
      structure.version.projectedVerseArrangement = verseArrangement

      songs.push({
        title,
        artist,
        composer,
        isFavorite,
        tagNames,
        structure,
        projectedLyrics,
        projectedVerseArrangement: verseArrangement,
        meta
      })
    }

    if (songs.length > 0) {
      addReport(buckets, {
        field: 'JSON body',
        status: 'retained',
        reason: `${songs.length} song(s) imported`
      })
    }

    const report: ImportCapabilityReport = {
      format: 'json',
      sourceFileName: fileName,
      ...buckets
    }
    return { songs, report }
  },
  export(input: ExportSongInput): SongExportResult {
    const degradations: ExportDegradationItem[] = []
    // Structured JSON export retains chords + meta losslessly.
    const exportObject = {
      title: input.title,
      artist: input.artist,
      composer: input.composer,
      lyrics: input.projectedLyrics,
      verseArrangement: input.projectedVerseArrangement,
      isFavorite: false,
      tagNames: input.tagNames,
      structure: input.structure
    }
    return {
      content: JSON.stringify(exportObject, null, 2),
      report: { format: 'json', items: degradations }
    }
  }
}
