import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { normalizeLyricMatchingText } from '../lyricTracking/normalizeLyricLine'
import type { SongSectionType } from '../types'
import type {
  LyricFormattingProposal,
  LyricSectionType
} from '../structuredGeneration/tasks/lyricFormatting'
import type { SourceDocument } from '../structuredGeneration/sourceSpans'
import { lineIdFromSourceSpanId } from './buildSourceDocumentFromEditor'
import { newSongModelId } from './ids'
import { preserveOccurrencePerformance } from './preserveOccurrencePerformance'
import type {
  ChordEventRecord,
  LyricLineRecord,
  PersistedSongStructure,
  SongSectionDefinitionRecord,
  SongSectionOccurrenceRecord
} from './types'

export type ApplyLyricFormattingProposalResult =
  | { ok: true; structure: PersistedSongStructure }
  | { ok: false; errors: string[] }

function definitionContentHash(type: SongSectionType, content: string): string {
  return hashStringFnv1a(`${type}\0${normalizeLyricMatchingText(content)}`)
}

function mapSectionType(type: LyricSectionType): SongSectionType {
  switch (type) {
    case 'chorus':
      return 'chorus'
    case 'bridge':
      return 'bridge'
    case 'tag':
    case 'intro':
      return 'tag'
    case 'outro':
      return 'outro'
    case 'verse':
    case 'unknown':
    default:
      return 'verse'
  }
}

function atomTextById(source: SourceDocument): Map<string, string> {
  return new Map(source.atoms.map((atom) => [atom.id, atom.text]))
}

function linesFromSpanIds(
  spanIds: string[],
  atomText: Map<string, string>,
  preserveLineIds: Map<string, LyricLineRecord>
): LyricLineRecord[] {
  const lines: LyricLineRecord[] = []
  spanIds.forEach((spanId, index) => {
    const text = atomText.get(spanId)
    if (text === undefined) return
    const normalized = text.endsWith('\n') ? text.slice(0, -1) : text
    const existingLineId = lineIdFromSourceSpanId(spanId)
    const existing = existingLineId ? preserveLineIds.get(existingLineId) : undefined
    const lineId = existing?.id ?? newSongModelId()
    lines.push({
      id: lineId,
      definitionId: 'pending',
      ordinal: index,
      displayText: normalized,
      matchingText: normalizeLyricMatchingText(normalized)
    })
  })
  return lines
}

function preserveChordsForLines(
  previous: ChordEventRecord[],
  nextLineIds: Set<string>
): ChordEventRecord[] {
  return previous.filter((chord) => nextLineIds.has(chord.lineId))
}

export function applyLyricFormattingProposal(
  current: PersistedSongStructure,
  source: SourceDocument,
  proposal: LyricFormattingProposal
): ApplyLyricFormattingProposalResult {
  if (proposal.sourceHash !== source.hash) {
    return { ok: false, errors: ['Proposal source hash is stale'] }
  }

  const atomText = atomTextById(source)
  const preserveLineIds = new Map(current.lines.map((line) => [line.id, line]))
  const versionId = current.version.id
  const arrangement =
    current.arrangements.find((entry) => entry.isDefault) ?? current.arrangements[0]
  if (!arrangement) {
    return { ok: false, errors: ['Song has no default arrangement'] }
  }

  const definitions: SongSectionDefinitionRecord[] = []
  const definitionById = new Map<string, SongSectionDefinitionRecord>()
  const definitionsByHash = new Map<string, SongSectionDefinitionRecord>()
  const lines: LyricLineRecord[] = []
  const occurrences: SongSectionOccurrenceRecord[] = []

  for (const [index, section] of proposal.sections.entries()) {
    const sectionType = mapSectionType(section.proposedType)
    const spanIds =
      section.slides.length > 0
        ? section.slides.flatMap((slide) => slide.sourceSpanIds)
        : section.sourceSpanIds
    const sectionLines = linesFromSpanIds(spanIds, atomText, preserveLineIds)
    if (sectionLines.length === 0) {
      return { ok: false, errors: [`Section ${index + 1} has no resolvable source spans`] }
    }

    const content = sectionLines.map((line) => line.displayText).join('\n')
    const contentHash = definitionContentHash(sectionType, content)
    const dedupeKey = `${sectionType}:${contentHash}`

    let definition: SongSectionDefinitionRecord | undefined
    if (section.repeatsDefinitionId) {
      definition = definitionById.get(section.repeatsDefinitionId)
      if (!definition) {
        return {
          ok: false,
          errors: [`Repeat definition ${section.repeatsDefinitionId} is not resolved`]
        }
      }
    } else {
      definition = definitionsByHash.get(dedupeKey)
      if (!definition) {
        const definitionId = newSongModelId()
        const orderedLineIds: string[] = []
        sectionLines.forEach((line, ordinal) => {
          line.definitionId = definitionId
          line.ordinal = ordinal
          orderedLineIds.push(line.id)
          lines.push(line)
        })
        definition = {
          id: definitionId,
          songVersionId: versionId,
          type: sectionType,
          label:
            section.label ??
            `${sectionType.charAt(0).toUpperCase()}${sectionType.slice(1)} ${definitions.length + 1}`,
          contentHash,
          ordinal: definitions.length,
          orderedLineIds
        }
        definitions.push(definition)
        definitionById.set(definitionId, definition)
        definitionsByHash.set(dedupeKey, definition)
      }
    }

    const occurrenceId = newSongModelId()
    occurrences.push({
      id: occurrenceId,
      arrangementId: arrangement.id,
      definitionId: definition.id,
      position: index,
      parseIndex: index,
      label: section.label ?? definition.label
    })
  }

  const nextLineIds = new Set(lines.map((line) => line.id))
  const chords = preserveChordsForLines(current.chords, nextLineIds)
  const orderedOccurrenceIds = occurrences.map((occurrence) => occurrence.id)

  const structure: PersistedSongStructure = {
    version: { ...current.version },
    definitions,
    lines,
    arrangements: current.arrangements.map((entry) =>
      entry.id === arrangement.id ? { ...entry, orderedOccurrenceIds } : entry
    ),
    occurrences,
    chords
  }

  preserveOccurrencePerformance(current, structure, arrangement.id)
  return { ok: true, structure }
}
