import { ARRANGEMENT_CODE, parseLyricsIntoSections } from '../lyrics/parseLyricsIntoSections'
import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { normalizeLyricMatchingText } from '../lyricTracking/normalizeLyricLine'
import type { SongSectionType } from '../types'
import { newSongModelId } from './ids'
import type {
  LyricLineRecord,
  PersistedSongStructure,
  SongArrangementRecord,
  SongSectionDefinitionRecord,
  SongSectionOccurrenceRecord,
  SongVersionMeta,
  SongVersionRecord
} from './types'

function definitionContentHash(type: SongSectionType, content: string): string {
  return hashStringFnv1a(`${type}\0${normalizeLyricMatchingText(content)}`)
}

export function projectVerseArrangementFromMarkers(
  lyrics: string | null | undefined
): string | null {
  const sections = parseLyricsIntoSections(lyrics ?? '')
  const labeled = sections.filter((s) => Boolean(s.label))
  if (labeled.length === 0) return null
  return labeled.map((s, i) => `${ARRANGEMENT_CODE[s.type]}${i + 1}`).join(' ')
}

/**
 * Build a persisted song structure from flat lyrics.
 * Marker/parse order wins for occurrences. Does not invent chords.
 */
export function buildPersistedStructureFromLyrics(input: {
  songId: string
  lyrics: string | null | undefined
  verseArrangement?: string | null
  versionId?: string
  arrangementId?: string
  createdAt?: Date
  meta?: Partial<SongVersionMeta>
}): PersistedSongStructure {
  const versionId = input.versionId ?? newSongModelId()
  const arrangementId = input.arrangementId ?? newSongModelId()
  const createdAt = input.createdAt ?? new Date()
  const sections = parseLyricsIntoSections(input.lyrics ?? '')

  const version: SongVersionRecord = {
    id: versionId,
    songId: input.songId,
    createdAt,
    meta: {
      originalKey: input.meta?.originalKey ?? null,
      defaultKey: input.meta?.defaultKey ?? null,
      tempoBpm: input.meta?.tempoBpm ?? null,
      timeSignature: input.meta?.timeSignature ?? null,
      label: input.meta?.label ?? null
    },
    projectedLyrics: input.lyrics ?? null,
    projectedVerseArrangement: input.verseArrangement ?? null
  }

  const definitions: SongSectionDefinitionRecord[] = []
  const lines: LyricLineRecord[] = []
  const occurrences: SongSectionOccurrenceRecord[] = []
  const definitionsByText = new Map<string, SongSectionDefinitionRecord>()

  for (const section of sections) {
    if (!section.content.trim() && sections.length > 1) continue

    const contentHash = definitionContentHash(section.type, section.content)
    const dedupeKey = `${section.type}:${section.content}`
    let definition = definitionsByText.get(dedupeKey)
    if (!definition) {
      const definitionId = newSongModelId()
      const contentLines = section.content.length > 0 ? section.content.split('\n') : ['']
      const orderedLineIds: string[] = []
      contentLines.forEach((displayText, ordinal) => {
        const lineId = newSongModelId()
        orderedLineIds.push(lineId)
        lines.push({
          id: lineId,
          definitionId,
          ordinal,
          displayText,
          matchingText: normalizeLyricMatchingText(displayText)
        })
      })
      definition = {
        id: definitionId,
        songVersionId: versionId,
        type: section.type,
        label: section.label,
        contentHash,
        ordinal: definitions.length,
        orderedLineIds
      }
      definitionsByText.set(dedupeKey, definition)
      definitions.push(definition)
    }

    occurrences.push({
      id: newSongModelId(),
      arrangementId,
      definitionId: definition.id,
      position: occurrences.length,
      parseIndex: section.index,
      label: section.label
    })
  }

  const arrangement: SongArrangementRecord = {
    id: arrangementId,
    songVersionId: versionId,
    name: 'Default',
    isDefault: true,
    orderedOccurrenceIds: occurrences.map((o) => o.id)
  }

  return {
    version,
    definitions,
    lines,
    arrangements: [arrangement],
    occurrences,
    chords: []
  }
}
