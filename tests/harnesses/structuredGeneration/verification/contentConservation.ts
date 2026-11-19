import {
  buildSourceDocument,
  type SourceDocument
} from '../../../../src/shared/structuredGeneration/sourceSpans'
import type { LyricFormattingProposal } from '../../../../src/shared/structuredGeneration/tasks/lyricFormatting'
import type { SlideGroupingProposal } from '../../../../src/shared/structuredGeneration/tasks/slideGrouping'
import { applyLyricFormattingProposal } from '../../../../src/shared/songModel/applyLyricFormattingProposal'
import { applySlideGroupingProposal } from '../../../../src/shared/songModel/applySlideGroupingProposal'
import type { PersistedSongStructure } from '../../../../src/shared/songModel/types'
import { newSongModelId } from '../../../../src/shared/songModel/ids'

export function sourceAtomConcat(source: SourceDocument): string {
  return source.atoms.map((atom) => atom.text).join('')
}

export function assignedTextFromLyricProposal(
  source: SourceDocument,
  proposal: LyricFormattingProposal
): string {
  const atomMap = new Map(source.atoms.map((atom) => [atom.id, atom.text]))
  const assigned: string[] = []
  for (const section of proposal.sections) {
    const spanLists =
      section.slides.length > 0
        ? section.slides.map((slide) => slide.sourceSpanIds)
        : [section.sourceSpanIds]
    for (const spans of spanLists) {
      for (const id of spans) {
        if (!assigned.includes(id)) assigned.push(id)
      }
    }
  }
  return assigned.map((id) => atomMap.get(id) ?? '').join('')
}

export function lyricProposalConservesSource(
  source: SourceDocument,
  proposal: LyricFormattingProposal
): boolean {
  return sourceAtomConcat(source) === assignedTextFromLyricProposal(source, proposal)
}

export function buildEmptyStructureForConservationTest(
  _source: SourceDocument,
  songId = 'conservation-test'
): PersistedSongStructure {
  const versionId = newSongModelId()
  const arrangementId = newSongModelId()
  return {
    version: {
      id: versionId,
      songId,
      createdAt: new Date(),
      meta: {
        originalKey: null,
        defaultKey: null,
        tempoBpm: null,
        timeSignature: null,
        label: null
      },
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
}

export function assignedTextFromAppliedStructure(structure: PersistedSongStructure): string {
  const lineById = new Map(structure.lines.map((line) => [line.id, line]))
  const defById = new Map(structure.definitions.map((definition) => [definition.id, definition]))
  const parts: string[] = []
  for (const occurrence of structure.occurrences.slice().sort((a, b) => a.position - b.position)) {
    const definition = defById.get(occurrence.definitionId)
    if (!definition) continue
    for (const lineId of definition.orderedLineIds) {
      const line = lineById.get(lineId)
      if (line) parts.push(`${line.displayText}\n`)
    }
  }
  return parts.join('')
}

export function applyLyricProposalPreservesSource(
  structure: PersistedSongStructure,
  source: SourceDocument,
  proposal: LyricFormattingProposal
): boolean {
  const result = applyLyricFormattingProposal(structure, source, proposal)
  if (!result.ok) return false
  return sourceAtomConcat(source) === assignedTextFromAppliedStructure(result.structure)
}

export function applySlideGroupingPreservesLines(
  structure: PersistedSongStructure,
  _source: SourceDocument,
  proposal: SlideGroupingProposal
): boolean {
  const before = structure.lines.map((line) => line.displayText)
  const result = applySlideGroupingProposal(structure, _source, proposal)
  if (!result.ok) return false
  const after = result.structure.lines.map((line) => line.displayText)
  return before.length === after.length && before.every((text, index) => text === after[index])
}

export function buildSourceFromFixtureAtoms(
  atoms: Array<{ id: string; text: string }>
): SourceDocument {
  return buildSourceDocument(atoms)
}
