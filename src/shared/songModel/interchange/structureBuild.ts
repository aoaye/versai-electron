import { normalizeLyricMatchingText } from '../../lyricTracking/normalizeLyricLine'
import { hashStringFnv1a } from '../../textMeasurement/generatedPageHash'
import type { SongSectionType } from '../../types'
import { ARRANGEMENT_CODE, SECTION_TYPE_LABELS } from '../../lyrics/parseLyricsIntoSections'
import { projectFlatFromStructure } from '../applySongEditorCommand'
import { newSongModelId } from '../ids'
import type {
  ChordEventRecord,
  ChordAnchor,
  LyricLineRecord,
  ParsedChordValue,
  PersistedSongStructure,
  SongArrangementRecord,
  SongSectionDefinitionRecord,
  SongSectionOccurrenceRecord,
  SongVersionMeta,
  SongVersionRecord
} from '../types'

export interface ParsedInterchangeChord {
  sourceToken: string
  parsed: ParsedChordValue
  anchor: ChordAnchor
}

export interface ParsedInterchangeLine {
  /** Display text (chords are attached via anchors). */
  displayText: string
  /** Chords whose {@link ChordAnchor} indexes are for this line. */
  chords: ParsedInterchangeChord[]
}

export interface ParsedInterchangeSection {
  type: SongSectionType
  label: string
  lines: ParsedInterchangeLine[]
}

export interface BuildStructureInput {
  songId?: string
  sections: ParsedInterchangeSection[]
  meta?: Partial<SongVersionMeta>
  createdAt?: Date
  versionId?: string
  arrangementId?: string
}

function definitionContentHash(type: SongSectionType, content: string): string {
  return hashStringFnv1a(`${type}\0${normalizeLyricMatchingText(content)}`)
}

/**
 * Build a PersistedSongStructure from parsed interchange sections. Each occurrence gets a distinct
 * definition (interchange callers are expected to have already flattened dedupe intent; if two
 * sections share identical content + type we still allocate one definition and reuse it).
 */
export function buildStructureFromInterchange(input: BuildStructureInput): PersistedSongStructure {
  const versionId = input.versionId ?? newSongModelId()
  const arrangementId = input.arrangementId ?? newSongModelId()
  const createdAt = input.createdAt ?? new Date()
  const songId = input.songId ?? newSongModelId()

  const version: SongVersionRecord = {
    id: versionId,
    songId,
    createdAt,
    meta: {
      originalKey: input.meta?.originalKey ?? null,
      defaultKey: input.meta?.defaultKey ?? null,
      tempoBpm: input.meta?.tempoBpm ?? null,
      timeSignature: input.meta?.timeSignature ?? null,
      label: input.meta?.label ?? null
    },
    projectedLyrics: null,
    projectedVerseArrangement: null
  }

  const definitions: SongSectionDefinitionRecord[] = []
  const lines: LyricLineRecord[] = []
  const chords: ChordEventRecord[] = []
  const occurrences: SongSectionOccurrenceRecord[] = []
  const definitionsByHash = new Map<string, SongSectionDefinitionRecord>()

  const typeCounts: Partial<Record<SongSectionType, number>> = {}

  input.sections.forEach((section, index) => {
    // Skip completely empty sections (no lines and no chords).
    const hasContent =
      section.lines.length > 0 &&
      section.lines.some((l) => l.displayText.length > 0 || l.chords.length > 0)
    if (!hasContent) return

    const contentText = section.lines.map((l) => l.displayText).join('\n')
    const contentHash = definitionContentHash(section.type, contentText)
    const dedupeKey = `${section.type}:${contentHash}`

    let definition = definitionsByHash.get(dedupeKey)
    // Anchors reference lineIds; when reusing a definition, remap incoming chord anchors to the
    // existing line ids so both occurrences read the same chord events.
    let lineIdByOrdinal: string[]

    if (!definition) {
      const definitionId = newSongModelId()
      const orderedLineIds: string[] = []
      const contentLines =
        section.lines.length > 0 ? section.lines : [{ displayText: '', chords: [] }]
      lineIdByOrdinal = []
      contentLines.forEach((pl, ordinal) => {
        const lineId = newSongModelId()
        orderedLineIds.push(lineId)
        lineIdByOrdinal.push(lineId)
        lines.push({
          id: lineId,
          definitionId,
          ordinal,
          displayText: pl.displayText,
          matchingText: normalizeLyricMatchingText(pl.displayText)
        })
      })
      typeCounts[section.type] = (typeCounts[section.type] ?? 0) + 1
      const fallbackLabel = `${SECTION_TYPE_LABELS[section.type]} ${typeCounts[section.type]}`
      definition = {
        id: definitionId,
        songVersionId: versionId,
        type: section.type,
        // Preserve explicit empty labels (parseLyricsIntoSections uses '' for unlabeled intros).
        label: section.label === undefined ? fallbackLabel : section.label,
        contentHash,
        ordinal: definitions.length,
        orderedLineIds
      }
      definitionsByHash.set(dedupeKey, definition)
      definitions.push(definition)

      section.lines.forEach((pl, ordinal) => {
        const lineId = lineIdByOrdinal[ordinal]
        for (const c of pl.chords) {
          chords.push({
            id: newSongModelId(),
            lineId,
            anchor: c.anchor,
            chord: c.parsed
          })
        }
      })
    } else {
      // Section reuses an existing definition; still allocate a fresh occurrence, but do not push
      // duplicate chords — the shared definition already carries them.
      lineIdByOrdinal = definition.orderedLineIds.slice()
      void lineIdByOrdinal
    }

    occurrences.push({
      id: newSongModelId(),
      arrangementId,
      definitionId: definition.id,
      position: occurrences.length,
      parseIndex: index,
      label: section.label === undefined ? definition.label : section.label
    })
  })

  const arrangement: SongArrangementRecord = {
    id: arrangementId,
    songVersionId: versionId,
    name: 'Default',
    isDefault: true,
    orderedOccurrenceIds: occurrences.map((o) => o.id)
  }

  const structure: PersistedSongStructure = {
    version,
    definitions,
    lines,
    arrangements: [arrangement],
    occurrences,
    chords
  }

  const flat = projectFlatFromStructure(structure)
  structure.version.projectedLyrics = flat.projectedLyrics
  structure.version.projectedVerseArrangement = flat.projectedVerseArrangement
  return structure
}

/** Convenience: default label formatting used by interchange adapters. */
export function defaultSectionLabel(type: SongSectionType, ordinal1Indexed: number): string {
  return `${SECTION_TYPE_LABELS[type]} ${ordinal1Indexed}`
}

/** Convenience: arrangement code letter used when reconstructing arrangements. */
export function sectionArrangementCode(type: SongSectionType): string {
  return ARRANGEMENT_CODE[type]
}
