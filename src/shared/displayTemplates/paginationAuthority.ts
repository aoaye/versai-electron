import type { DisplayOutputId, DisplayTemplateAssignments, TemplateDiagnostic } from './types'

export const DEFAULT_PAGINATION_AUTHORITY: DisplayOutputId = 'audience'

export function resolvePaginationAuthority(
  assignments?: DisplayTemplateAssignments | null
): DisplayOutputId {
  const authority = assignments?.paginationAuthority
  if (authority === 'audience' || authority === 'stage' || authority === 'stream') {
    return authority
  }
  return DEFAULT_PAGINATION_AUTHORITY
}

/**
 * Stub contract for VRS-121: every output shares the authoritative page count.
 * Non-authoritative outputs that cannot fit at minimum never invent extra pages;
 * they surface a pre-service warning instead.
 */
export function resolveSharedPageCounts(args: {
  authorityPageCount: number
  authorityId: DisplayOutputId
  outputs: readonly DisplayOutputId[]
  /** Whether each non-authority output can fit the authority pages at min size. */
  fitsAtMinimum?: Partial<Record<DisplayOutputId, boolean>>
}): {
  pageCounts: Record<DisplayOutputId, number>
  warnings: TemplateDiagnostic[]
} {
  const pageCount = Math.max(0, Math.floor(args.authorityPageCount))
  const pageCounts = {} as Record<DisplayOutputId, number>
  const warnings: TemplateDiagnostic[] = []

  for (const outputId of args.outputs) {
    pageCounts[outputId] = pageCount
    if (outputId === args.authorityId) continue
    const fits = args.fitsAtMinimum?.[outputId]
    if (fits === false) {
      warnings.push({
        code: 'non_authority_overflow',
        message: `${labelOutput(outputId)} cannot fit content at its minimum size for the ${labelOutput(args.authorityId)}-authoritative page count (${pageCount}). It will not invent extra pages.`,
        severity: 'warning',
        outputId
      })
    }
  }

  return { pageCounts, warnings }
}

function labelOutput(id: DisplayOutputId): string {
  if (id === 'audience') return 'Audience'
  if (id === 'stage') return 'Stage'
  return 'Stream'
}

export function setPaginationAuthority(
  assignments: DisplayTemplateAssignments,
  authority: DisplayOutputId
): DisplayTemplateAssignments {
  return {
    ...assignments,
    paginationAuthority: authority
  }
}
