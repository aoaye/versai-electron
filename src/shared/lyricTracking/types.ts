import type { ProjectSlide, SongSectionType } from '../types'

export const LYRIC_TRACKING_DOCUMENT_VERSION = 1 as const

export interface LyricLine {
  id: string
  definitionId: string
  occurrenceId: string
  occurrenceLineIndex: number
  displayText: string
  matchingText: string
}

export interface LyricSectionDefinition {
  id: string
  type: SongSectionType
  label: string
  normalizedContentHash: string
  lineIds: string[]
}

export interface LyricSectionOccurrence {
  id: string
  definitionId: string
  parseIndex: number
  occurrenceIndex: number
  type: SongSectionType
  label: string
  previousOccurrenceId?: string
  nextOccurrenceId?: string
}

export interface LyricTrackingSlide {
  slideId: string
  sourceSlideId?: string
  occurrenceId: string
  lineIds: string[]
  pageIndex?: number
  pageCount?: number
}

export interface LyricTrackingDocument {
  version: typeof LYRIC_TRACKING_DOCUMENT_VERSION
  songId: string
  sourceRevision: string
  sectionDefinitions: LyricSectionDefinition[]
  occurrences: LyricSectionOccurrence[]
  slides: LyricTrackingSlide[]
  linesById: Record<string, LyricLine>
  slidesById: Record<string, LyricTrackingSlide>
  definitionsById: Record<string, LyricSectionDefinition>
  occurrencesById: Record<string, LyricSectionOccurrence>
}

/** Logical slide → line mapping produced during the same parse as slide generation. */
export interface LyricLogicalSlideMap {
  slideId: string
  occurrenceId: string
  lineIds: string[]
}

export interface BuildLyricTrackingDocumentInput {
  songId: string
  lyrics: string | null | undefined
  slides: ProjectSlide[]
  sourceRevision?: string
  /** Pre-built logical maps when available (same pass as lyricsToSlides). */
  logicalSlideMaps?: LyricLogicalSlideMap[]
  templateRevision?: number
  splitRulesFingerprint?: string
  songUpdatedAt?: string | number | Date | null
}
