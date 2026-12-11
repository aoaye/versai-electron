export const SONG_MUSIC_MODEL_VERSION = 1 as const

export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11

export type ChordParseStatus = 'ok' | 'unsupported' | 'ambiguous'

export type NotationSystem = 'letter' | 'nashville' | 'roman'

export type Accidental = '#' | 'b'

export interface ChordBassNote {
  root: PitchClass
  accidental: Accidental | null
}

export interface ParsedChordValue {
  root: PitchClass
  accidental: Accidental | null
  quality: string
  extensions: string[]
  bass: ChordBassNote | null
  sourceToken: string
  status: ChordParseStatus
  warning?: string
}

export type ChordAnchorKind = 'lyric_range' | 'line_boundary' | 'beat'

export interface ChordLyricRangeAnchor {
  kind: 'lyric_range'
  /** UTF-16 code-unit offsets into the definition line displayText (JS string indices). */
  startOffset: number
  endOffset: number
}

export interface ChordLineBoundaryAnchor {
  kind: 'line_boundary'
  position: 'before' | 'after'
}

export interface ChordBeatAnchor {
  kind: 'beat'
  beat: number
  measure?: number | null
}

export type ChordAnchor = ChordLyricRangeAnchor | ChordLineBoundaryAnchor | ChordBeatAnchor

export interface SongVersionMeta {
  originalKey: string | null
  defaultKey: string | null
  tempoBpm: number | null
  timeSignature: string | null
  label: string | null
}

export interface SongVersionRecord {
  id: string
  songId: string
  createdAt: Date
  meta: SongVersionMeta
  /** Exact flat lyrics snapshot dual-written with this version. */
  projectedLyrics: string | null
  projectedVerseArrangement: string | null
}

export interface SongSectionDefinitionRecord {
  id: string
  songVersionId: string
  type: import('../types').SongSectionType
  label: string
  contentHash: string
  ordinal: number
  orderedLineIds: string[]
}

export interface SongPerformanceAnnotations {
  concertKey?: string
  tempoBpm?: number
  timeSignature?: string
  bars?: number
  cue?: string
}

export interface SongArrangementRecord {
  id: string
  songVersionId: string
  name: string
  isDefault: boolean
  orderedOccurrenceIds: string[]
  performance?: SongPerformanceAnnotations
}

export interface SongSectionOccurrenceRecord {
  id: string
  arrangementId: string
  definitionId: string
  position: number
  parseIndex: number
  performance?: SongPerformanceAnnotations
  /** Occurrence-scoped label (e.g. "Verse 2"); definition may keep the first label. */
  label: string
}

export interface LyricLineRecord {
  id: string
  definitionId: string
  ordinal: number
  displayText: string
  matchingText: string
}

export interface ChordEventRecord {
  id: string
  lineId: string
  anchor: ChordAnchor
  chord: ParsedChordValue
}

/** Reviewed projection grouping from VRS-212 (source span IDs only). */
export interface ProjectionSlideGroupRecord {
  sourceSpanIds: string[]
}

export type SongVersionPolicy = 'pinned' | 'follow_latest'

export interface PersistedSongStructure {
  version: SongVersionRecord
  definitions: SongSectionDefinitionRecord[]
  lines: LyricLineRecord[]
  arrangements: SongArrangementRecord[]
  occurrences: SongSectionOccurrenceRecord[]
  chords: ChordEventRecord[]
  /** Optional operator-approved slide groups keyed by VRS-211 source spans. */
  lyricReview?: import('./lyricReview').LyricReviewSource | null
  projectionSlideGroups?: ProjectionSlideGroupRecord[] | null
}

export const CONTENT_VERSION_FIELDS = [
  'lyrics',
  'verseArrangement',
  'originalKey',
  'defaultKey',
  'tempoBpm',
  'timeSignature',
  'chords'
] as const

export const METADATA_ONLY_FIELDS = ['title', 'artist', 'composer', 'isFavorite', 'tags'] as const
