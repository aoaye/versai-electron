import { chordProAdapter } from './chordPro'
import { openSongAdapter } from './openSong'
import { openLyricsAdapter, isOpenLyricsRootMarkup } from './openLyrics'
import { txtAdapter, jsonAdapter } from './txtJson'
import type {
  ExportSongInput,
  ImportCapabilityReport,
  InterchangeFormat,
  SongExportAdapter,
  SongExportResult,
  SongImportResult
} from './types'

export interface ImportSongsOptions {
  DOMParser?: typeof DOMParser
}

export function sniffFormat(content: string, fileName: string): InterchangeFormat {
  const trimmed = content.trim()
  const ext = fileName.toLowerCase().split('.').pop() ?? ''

  // Filename extension carries strong intent — respect it before content sniffing.
  if (ext === 'json') return 'json'
  if (ext === 'txt') return 'txt'
  if (['chordpro', 'pro', 'chopro', 'cho', 'crd'].includes(ext)) return 'chordpro'
  if (ext === 'openlyrics') return 'openlyrics'

  if (trimmed.startsWith('<?xml') || trimmed.startsWith('<')) {
    return isOpenLyricsRootMarkup(trimmed) ? 'openlyrics' : 'opensong'
  }
  if (ext === 'xml') {
    // Content already checked above; bare .xml without XML markup defaults to OpenSong.
    return 'opensong'
  }

  if (trimmed.startsWith('[')) return 'json'
  if (trimmed.startsWith('{')) {
    // ChordPro directives look like `{title: ...}` which JSON.parse rejects.
    try {
      JSON.parse(trimmed)
      return 'json'
    } catch {
      // Not valid JSON — fall through to ChordPro / TXT detection below.
    }
  }

  // ChordPro: directives, or inline chord brackets that are not VersAI section markers.
  if (/\{[a-zA-Z_]+(?::[^}]*)?\}/.test(trimmed)) return 'chordpro'
  if (/\[[A-G][#b]?(?:m|maj|min|dim|aug|sus|add|\d)*(?:\/[A-G][#b]?)?\]/.test(trimmed)) {
    return 'chordpro'
  }
  return 'txt'
}

function failedXmlImport(
  fileName: string,
  format: 'opensong' | 'openlyrics',
  err: unknown
): SongImportResult {
  const message = err instanceof Error ? err.message : String(err)
  const item = {
    field: format,
    status: 'discarded' as const,
    reason: `Failed to parse ${format} XML: ${message}. Import aborted (not converted to plain text).`
  }
  return {
    songs: [],
    report: {
      format,
      sourceFileName: fileName,
      retained: [],
      normalized: [],
      unsupported: [],
      discarded: [item],
      items: [item]
    }
  }
}

export function importSongs(
  content: string,
  fileName: string,
  options?: ImportSongsOptions
): SongImportResult {
  const trimmed = content.trim()
  if (!trimmed) {
    return {
      songs: [],
      report: {
        format: 'txt',
        sourceFileName: fileName,
        retained: [],
        normalized: [],
        unsupported: [],
        discarded: [],
        items: []
      }
    }
  }

  const format = sniffFormat(content, fileName)

  switch (format) {
    case 'json':
      try {
        return jsonAdapter.import({ content, fileName })
      } catch {
        // Fallback: not valid JSON → treat as flat text so users don't lose the import.
        return txtAdapter.import({ content, fileName })
      }
    case 'openlyrics':
      try {
        return openLyricsAdapter.import({ content, fileName, DOMParser: options?.DOMParser })
      } catch (err) {
        return failedXmlImport(fileName, 'openlyrics', err)
      }
    case 'opensong':
      try {
        return openSongAdapter.import({ content, fileName, DOMParser: options?.DOMParser })
      } catch (err) {
        return failedXmlImport(fileName, 'opensong', err)
      }
    case 'chordpro':
      return chordProAdapter.import({ content, fileName })
    case 'txt':
    default:
      return txtAdapter.import({ content, fileName })
  }
}

const EXPORT_ADAPTERS: Record<InterchangeFormat, SongExportAdapter> = {
  chordpro: chordProAdapter,
  opensong: openSongAdapter,
  openlyrics: openLyricsAdapter,
  txt: txtAdapter,
  json: jsonAdapter
}

export function exportSong(format: InterchangeFormat, input: ExportSongInput): SongExportResult {
  const adapter = EXPORT_ADAPTERS[format]
  if (!adapter) throw new Error(`Unsupported export format: ${format}`)
  const result = adapter.export(input)
  const annotated = [...input.structure.arrangements, ...input.structure.occurrences].some(
    (record) => record.performance && Object.keys(record.performance).length > 0
  )
  if (format !== 'json' && annotated) {
    result.report.items.push({
      feature: 'performance annotations',
      reason: 'Arrangement defaults and section occurrence overrides are omitted by this export'
    })
  }
  return result
}

/** Convenience: choose an export format from a file path/extension. */
export function formatFromExtension(pathOrExt: string): InterchangeFormat {
  const ext = pathOrExt.toLowerCase().split('.').pop() ?? ''
  if (ext === 'json') return 'json'
  if (ext === 'txt') return 'txt'
  if (['chordpro', 'pro', 'chopro', 'cho', 'crd'].includes(ext)) return 'chordpro'
  if (ext === 'openlyrics') return 'openlyrics'
  if (ext === 'xml') return 'opensong'
  return 'txt'
}

/** Convenience aggregation used by dialogs: does the report warrant user review? */
export function reportRequiresReview(report: ImportCapabilityReport): boolean {
  return (
    report.normalized.length > 0 || report.unsupported.length > 0 || report.discarded.length > 0
  )
}
