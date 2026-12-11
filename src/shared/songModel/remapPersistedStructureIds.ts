import { buildSourceDocumentFromStructure } from './buildSourceDocumentFromEditor'
import { newSongModelId } from './ids'
import type { PersistedSongStructure } from './types'

/**
 * Clone a structure onto entirely new primary keys (immutable versioning).
 * Required before insert because line/definition/chord ids are globally unique.
 */
export function remapPersistedStructureIds(
  input: PersistedSongStructure,
  options: { songId: string; versionId?: string; createdAt?: Date }
): PersistedSongStructure {
  const structure = structuredClone(input)
  const versionId = options.versionId ?? newSongModelId()
  const createdAt = options.createdAt ?? new Date()

  const defMap = new Map<string, string>()
  const lineMap = new Map<string, string>()
  const arrangementMap = new Map<string, string>()
  const occurrenceMap = new Map<string, string>()
  const chordMap = new Map<string, string>()

  for (const def of structure.definitions) defMap.set(def.id, newSongModelId())
  for (const line of structure.lines) lineMap.set(line.id, newSongModelId())
  for (const arrangement of structure.arrangements)
    arrangementMap.set(arrangement.id, newSongModelId())
  for (const occ of structure.occurrences) occurrenceMap.set(occ.id, newSongModelId())
  for (const chord of structure.chords) chordMap.set(chord.id, newSongModelId())

  structure.version = {
    ...structure.version,
    id: versionId,
    songId: options.songId,
    createdAt
  }

  structure.definitions = structure.definitions.map((def) => ({
    ...def,
    id: defMap.get(def.id)!,
    songVersionId: versionId,
    orderedLineIds: def.orderedLineIds.map((id) => lineMap.get(id) ?? id)
  }))

  structure.lines = structure.lines.map((line) => ({
    ...line,
    id: lineMap.get(line.id)!,
    definitionId: defMap.get(line.definitionId) ?? line.definitionId
  }))

  structure.arrangements = structure.arrangements.map((arrangement) => ({
    ...arrangement,
    id: arrangementMap.get(arrangement.id)!,
    songVersionId: versionId,
    orderedOccurrenceIds: arrangement.orderedOccurrenceIds.map((id) => occurrenceMap.get(id) ?? id)
  }))

  structure.occurrences = structure.occurrences.map((occ) => ({
    ...occ,
    id: occurrenceMap.get(occ.id)!,
    arrangementId: arrangementMap.get(occ.arrangementId) ?? occ.arrangementId,
    definitionId: defMap.get(occ.definitionId) ?? occ.definitionId
  }))

  structure.chords = structure.chords.map((chord) => ({
    ...chord,
    id: chordMap.get(chord.id)!,
    lineId: lineMap.get(chord.lineId) ?? chord.lineId
  }))

  if (input.projectionSlideGroups?.length) {
    const previous = buildSourceDocumentFromStructure(input).atoms
    const next = buildSourceDocumentFromStructure(structure).atoms
    const newIdByOld = new Map(previous.map((atom, i) => [atom.id, next[i]!.id]))
    const ids = input.projectionSlideGroups.flatMap((group) => group.sourceSpanIds)
    structure.projectionSlideGroups =
      ids.length === previous.length && ids.every((id, i) => id === previous[i]?.id)
        ? input.projectionSlideGroups.map((group) => ({
            sourceSpanIds: group.sourceSpanIds.map((id) => newIdByOld.get(id)!)
          }))
        : null
  }
  return structure
}
