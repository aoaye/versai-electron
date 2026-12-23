import type { SongSectionType } from '../types'
import type {
  ChordAnchor,
  NotationSystem,
  PersistedSongStructure,
  PitchClass,
  ProjectionSlideGroupRecord,
  SongPerformanceAnnotations,
  SongVersionMeta
} from './types'
import { newSongModelId } from './ids'

export interface SongEditorProjectionState {
  displayKey: string | null
  capo: number
  notationSystem: NotationSystem
  enharmonicPrefer: '#' | 'b' | null
}

export interface SongEditorDocument {
  songId: string | null
  title: string
  artist: string | null
  composer: string | null
  isFavorite: boolean
  tags: string[]
  structure: PersistedSongStructure
  projectedLyrics: string | null
  projectedVerseArrangement: string | null
}

export type ChordAnchorConflict = {
  kind: 'chord_anchor_conflict'
  chordId: string
  reason: string
}

export type SongEditConflict =
  | ChordAnchorConflict
  | { kind: 'performance_conflict'; reason: string }

export type SongEditorCommand =
  | {
      type: 'insert_chord'
      lineId: string
      sourceToken: string
      anchor: ChordAnchor
      chordId?: string
    }
  | { type: 'update_chord_token'; chordId: string; sourceToken: string }
  | { type: 'delete_chord'; chordId: string }
  | { type: 'move_chord_anchor'; chordId: string; anchor: ChordAnchor; lineId?: string }
  | { type: 'set_chord_anchor_kind'; chordId: string; anchor: ChordAnchor }
  | {
      type: 'replace_line_text'
      lineId: string
      displayText: string
      /** When deleting range that would orphan anchors without remap — force remove. */
      resolveConflicts?: 'remove' | 'block'
    }
  | {
      type: 'insert_line'
      definitionId: string
      afterOrdinal?: number
      displayText?: string
    }
  | { type: 'delete_line'; lineId: string }
  | {
      type: 'insert_section'
      sectionType: SongSectionType
      label?: string
      afterOccurrenceId?: string | null
      content?: string
    }
  | { type: 'set_section_type'; definitionId: string; sectionType: SongSectionType; label?: string }
  | { type: 'rename_section'; occurrenceId: string; label: string }
  | { type: 'reorder_occurrence'; occurrenceId: string; toPosition: number }
  | {
      type: 'set_performance_annotations'
      target: 'arrangement' | 'occurrence'
      id: string
      performance: SongPerformanceAnnotations
    }
  | { type: 'set_original_key'; originalKey: string | null }
  | { type: 'set_default_key'; defaultKey: string | null }
  | { type: 'set_tempo_bpm'; tempoBpm: number | null }
  | { type: 'set_time_signature'; timeSignature: string | null }
  | { type: 'set_title'; title: string }
  | { type: 'set_artist'; artist: string | null }
  | { type: 'set_composer'; composer: string | null }
  | { type: 'set_tags'; tags: string[] }
  | { type: 'set_favorite'; isFavorite: boolean }
  | { type: 'apply_lyric_structure'; structure: PersistedSongStructure; title?: string }
  | {
      type: 'apply_bulk_lyrics'
      preferredLines?: number
      lyrics: string
      /** When bulk rewrite would orphan chords — force remove or block commit. */
      resolveConflicts?: 'remove' | 'block'
    }
  | {
      type: 'apply_projection_slide_groups'
      projectionSlideGroups: ProjectionSlideGroupRecord[] | null
    }

export interface ApplySongEditorCommandResult {
  doc: SongEditorDocument
  conflicts: SongEditConflict[]
}

export function emptySongEditorDocument(input?: {
  songId?: string | null
  title?: string
}): SongEditorDocument {
  const versionId = newSongModelId()
  const arrangementId = newSongModelId()
  const structure: PersistedSongStructure = {
    version: {
      id: versionId,
      songId: input?.songId ?? 'draft',
      createdAt: new Date(),
      meta: emptyMeta(),
      projectedLyrics: null,
      projectedVerseArrangement: null
    },
    definitions: [],
    lines: [],
    arrangements: [
      {
        id: arrangementId,
        songVersionId: versionId,
        name: 'Default',
        isDefault: true,
        orderedOccurrenceIds: []
      }
    ],
    occurrences: [],
    chords: []
  }
  return {
    songId: input?.songId ?? null,
    title: input?.title ?? 'Untitled Song',
    artist: null,
    composer: null,
    isFavorite: false,
    tags: [],
    structure,
    projectedLyrics: null,
    projectedVerseArrangement: null
  }
}

function emptyMeta(): SongVersionMeta {
  return {
    originalKey: null,
    defaultKey: null,
    tempoBpm: null,
    timeSignature: null,
    label: null
  }
}

export function documentFromStructure(input: {
  songId: string
  title: string
  artist: string | null
  composer: string | null
  isFavorite: boolean
  tags: string[]
  structure: PersistedSongStructure
}): SongEditorDocument {
  return {
    songId: input.songId,
    title: input.title,
    artist: input.artist,
    composer: input.composer,
    isFavorite: input.isFavorite,
    tags: input.tags,
    structure: input.structure,
    projectedLyrics: input.structure.version.projectedLyrics,
    projectedVerseArrangement: input.structure.version.projectedVerseArrangement
  }
}

export function defaultProjectionState(): SongEditorProjectionState {
  return {
    displayKey: null,
    capo: 0,
    notationSystem: 'letter',
    enharmonicPrefer: null
  }
}

/** Parse a key letter like "C", "F#", "Bb" into a pitch class; null if unrecognized. */
export function pitchClassFromKey(key: string | null | undefined): PitchClass | null {
  if (!key) return null
  const match = /^([A-Ga-g])([#b]?)/.exec(key.trim())
  if (!match) return null
  const map: Record<string, PitchClass> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11
  }
  const base = map[match[1]!.toUpperCase()]
  if (base === undefined) return null
  let pc = base as number
  if (match[2] === '#') pc = (pc + 1) % 12
  if (match[2] === 'b') pc = (pc + 11) % 12
  return pc as PitchClass
}
