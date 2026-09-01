import type { SlideGroupingProposal } from '../structuredGeneration/tasks/slideGrouping'
import type { SourceDocument } from '../structuredGeneration/sourceSpans'
import type { PersistedSongStructure, ProjectionSlideGroupRecord } from './types'

export type ApplySlideGroupingProposalResult =
  | { ok: true; structure: PersistedSongStructure; groups: ProjectionSlideGroupRecord[] }
  | { ok: false; errors: string[] }

export function applySlideGroupingProposal(
  structure: PersistedSongStructure,
  source: SourceDocument,
  proposal: SlideGroupingProposal
): ApplySlideGroupingProposalResult {
  if (proposal.sourceHash !== source.hash) {
    return { ok: false, errors: ['Proposal source hash is stale'] }
  }

  const groups: ProjectionSlideGroupRecord[] = proposal.groups.map((group) => ({
    sourceSpanIds: [...group.sourceSpanIds]
  }))

  if (groups.length === 0) {
    return { ok: false, errors: ['Proposal has no slide groups'] }
  }

  return {
    ok: true,
    groups,
    structure: {
      ...structure,
      projectionSlideGroups: groups
    }
  }
}

export function clearProjectionSlideGroups(
  structure: PersistedSongStructure
): PersistedSongStructure {
  return {
    ...structure,
    projectionSlideGroups: null
  }
}
