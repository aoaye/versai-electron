import { hashStringFnv1a } from '../textMeasurement/generatedPageHash'
import { normalizeLyricMatchingText } from '../lyricTracking/normalizeLyricLine'
import type { SongSectionType } from '../types'
import type {
  LyricFormattingProposal,
  LyricSectionType
} from '../structuredGeneration/tasks/lyricFormatting'
import type { SourceDocument } from '../structuredGeneration/sourceSpans'
import {
  buildSourceDocumentFromStructure,
  lineIdFromSourceSpanId
} from './buildSourceDocumentFromEditor'
import { newSongModelId } from './ids'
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

  const others = current.occurrences.filter((occ) => occ.arrangementId !== arrangement.id)
  const sharedDefinitions = new Set(others.map((occ) => occ.definitionId))
  const retainedLines = current.lines.filter((line) => sharedDefinitions.has(line.definitionId))
  const usedIds = new Set(retainedLines.map((line) => line.id))
  const chordCopies: ChordEventRecord[] = []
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
    const dedupeKey = JSON.stringify([
      sectionType,
      sectionLines.map((line) => [
        line.displayText,
        current.chords
          .filter((chord) => chord.lineId === line.id)
          .map((chord) => [chord.anchor, chord.chord])
      ])
    ])

    let definition: SongSectionDefinitionRecord | undefined
    if (section.repeatsDefinitionId) {
      definition = definitionById.get(section.repeatsDefinitionId)
      if (!definition || definitionsByHash.get(dedupeKey) !== definition) {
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
          if (usedIds.has(line.id)) {
            const original = line.id
            line.id = newSongModelId()
            chordCopies.push(
              ...current.chords
                .filter((chord) => chord.lineId === original)
                .map((chord) => ({ ...chord, id: newSongModelId(), lineId: line.id }))
            )
          }
          usedIds.add(line.id)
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

  const chords = [...current.chords.filter((chord) => usedIds.has(chord.lineId)), ...chordCopies]
  const orderedOccurrenceIds = occurrences.map((occurrence) => occurrence.id)

  const structure: PersistedSongStructure = {
    version: { ...current.version },
    lyricReview: current.lyricReview,
    definitions: [
      ...current.definitions.filter((def) => sharedDefinitions.has(def.id)),
      ...definitions
    ],
    lines: [...retainedLines, ...lines],
    arrangements: current.arrangements.map((entry) =>
      entry.id === arrangement.id ? { ...entry, orderedOccurrenceIds } : entry
    ),
    occurrences,
    chords
  }

  // Proposals conserve every source line in order. Exact span boundaries
  // identify annotated occurrences even when a label or section type changes.
  const annotated = new Map<number, SongSectionOccurrenceRecord>()
  const byId = new Map(current.occurrences.map((o) => [o.id, o]))
  const counts = new Map(current.definitions.map((d) => [d.id, d.orderedLineIds.length]))
  let offset = 0
  for (const id of arrangement.orderedOccurrenceIds) {
    const occurrence = byId.get(id)
    if (!occurrence) continue
    if (occurrence.performance) annotated.set(offset, occurrence)
    offset += counts.get(occurrence.definitionId) ?? 0
  }
  offset = 0
  for (const [i, section] of proposal.sections.entries()) {
    const prior = annotated.get(offset)
    const length = section.slides.length
      ? section.slides.reduce((total, slide) => total + slide.sourceSpanIds.length, 0)
      : section.sourceSpanIds.length
    if (prior?.performance && counts.get(prior.definitionId) === length) {
      occurrences[i].performance = { ...prior.performance }
      annotated.delete(offset)
    }
    offset += length
  }
  if (annotated.size)
    return {
      ok: false,
      errors: [
        'Keep section boundaries around musician cues and musical settings or remove the settings before restructuring.'
      ]
    }
  structure.occurrences.push(...others)
  const grouped = proposal.sections.flatMap((section) =>
    section.slides.length ? section.slides : [{ sourceSpanIds: section.sourceSpanIds }]
  )
  const proposedIds = grouped.flatMap((group) => group.sourceSpanIds)
  const atoms = buildSourceDocumentFromStructure(structure).atoms
  if (
    proposedIds.length !== source.atoms.length ||
    atoms.length !== proposedIds.length ||
    proposedIds.some(
      (id, i) =>
        id !== source.atoms[i].id ||
        atoms[i].text.replace(/\n$/, '') !== source.atoms[i].text.replace(/\n$/, '')
    )
  ) {
    return { ok: false, errors: ['Proposal must preserve every lyric line in order'] }
  }
  let index = 0
  structure.projectionSlideGroups = grouped.map((group) => ({
    sourceSpanIds: group.sourceSpanIds.map(() => atoms[index++].id)
  }))
  return { ok: true, structure }
}
