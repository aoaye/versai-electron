import type { ProjectSlide } from '../types'
import type { SourceDocument } from '../structuredGeneration/sourceSpans'
import { buildSourceDocumentFromStructure } from './buildSourceDocumentFromEditor'
import type { PersistedSongStructure, ProjectionSlideGroupRecord } from './types'

export function buildSlideTextsFromGroups(
  source: SourceDocument,
  groups: ProjectionSlideGroupRecord[]
): string[] {
  const atomMap = new Map(source.atoms.map((atom) => [atom.id, atom.text]))
  return groups.map((group) => {
    return group.sourceSpanIds
      .map((id) => (atomMap.get(id) ?? '').replace(/\n$/, ''))
      .join('\n')
      .replace(/^\n+|\n+$/g, '')
  })
}

export function buildDefaultProjectionSlideGroups(
  source: SourceDocument
): ProjectionSlideGroupRecord[] {
  return source.atoms.map((atom) => ({ sourceSpanIds: [atom.id] }))
}

export function buildProjectionSlidesFromStructure(
  structure: PersistedSongStructure,
  idPrefix: string
): ProjectSlide[] | null {
  const groups = structure.projectionSlideGroups
  if (!groups?.length) return null
  const source = buildSourceDocumentFromStructure(structure)
  const ids = groups.flatMap((group) => group.sourceSpanIds)
  if (
    groups.some((group) => !group.sourceSpanIds.length) ||
    ids.length !== source.atoms.length ||
    !ids.every((id, i) => id === source.atoms[i]?.id)
  )
    return null
  return buildProjectSlidesFromGroups(source, groups, idPrefix)
}

export function buildProjectSlidesFromGroups(
  source: SourceDocument,
  groups: ProjectionSlideGroupRecord[],
  idPrefix: string
): ProjectSlide[] {
  return buildSlideTextsFromGroups(source, groups).map((text, index) => ({
    id: `${idPrefix}-${index + 1}`,
    text
  }))
}
