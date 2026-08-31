import type { PersistedSongStructure, SongVersionMeta } from '../types'

/** Recognized interchange formats. TXT/JSON round trip without invented chords. */
export type InterchangeFormat = 'chordpro' | 'opensong' | 'openlyrics' | 'txt' | 'json'

/** How a source token was handled by the import adapter. */
export type ImportItemStatus =
  | 'retained' // Round-trip preserved (e.g. inline [D] chord, section marker).
  | 'normalized' // Preserved with mapping (e.g. OpenSong `. C  F ` → column-anchored chord).
  | 'unsupported' // Recognized but structurally cannot be modeled (e.g. per-verse chord tab lines).
  | 'discarded' // Deliberately dropped (e.g. inline HTML `<br/>` after conversion to newlines).

export interface ImportReportItem {
  /** Human-readable name of the field / token / feature. */
  field: string
  status: ImportItemStatus
  reason?: string
  /** Optional line number in the source content (1-indexed). */
  line?: number
}

export interface ImportCapabilityReport {
  format: InterchangeFormat
  sourceFileName: string
  /** Convenience buckets keyed by status; also mirrored in {@link items}. */
  retained: ImportReportItem[]
  normalized: ImportReportItem[]
  unsupported: ImportReportItem[]
  discarded: ImportReportItem[]
  /** Chronological list of every report entry. */
  items: ImportReportItem[]
}

export interface ImportedSong {
  title: string
  artist: string | null
  composer: string | null
  isFavorite: boolean
  tagNames: string[]
  /** VRS-172 canonical structure with sections, lines, chords, and meta. */
  structure: PersistedSongStructure
  /** Projected flat lyrics for legacy consumers / TXT display fit. */
  projectedLyrics: string | null
  projectedVerseArrangement: string | null
  meta: SongVersionMeta
}

export interface SongImportResult {
  songs: ImportedSong[]
  report: ImportCapabilityReport
}

export interface SongImportAdapter {
  format: InterchangeFormat
  import(input: {
    content: string
    fileName: string
    DOMParser?: typeof DOMParser
  }): SongImportResult
}

/** A single feature a target format could not fully express. */
export interface ExportDegradationItem {
  feature: string
  reason: string
}

export interface ExportDegradationReport {
  format: InterchangeFormat
  items: ExportDegradationItem[]
}

export interface ExportSongInput {
  title: string
  artist: string | null
  composer: string | null
  tagNames: string[]
  structure: PersistedSongStructure
  /** Flat projection is used only as a lyric-only fallback when the format cannot express chords. */
  projectedLyrics: string | null
  projectedVerseArrangement: string | null
}

export interface SongExportResult {
  content: string
  report: ExportDegradationReport
}

export interface SongExportAdapter {
  format: InterchangeFormat
  extensions: string[]
  export(input: ExportSongInput): SongExportResult
}
