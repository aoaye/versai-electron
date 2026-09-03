/**
 * Pure dependency preview for selective analysis reruns (VRS-226).
 * Upstream regenerates never silently replace ACCEPTED notes or manual_locked blocks.
 */

export const ANALYSIS_DOMAINS = ['timeline', 'planAlignment', 'topics', 'facts', 'notes'] as const

export type AnalysisDomain = (typeof ANALYSIS_DOMAINS)[number]

/** Domains that become stale when `scope` is regenerated (excluding scope itself). */
const DOWNSTREAM: Record<AnalysisDomain, readonly AnalysisDomain[]> = {
  timeline: ['planAlignment', 'topics', 'facts', 'notes'],
  planAlignment: [],
  topics: ['facts', 'notes'],
  facts: ['notes'],
  notes: []
}

export interface DownstreamStaleContext {
  hasAcceptedNotes?: boolean
  hasManualLockedBlocks?: boolean
}

export interface DownstreamStalePreview {
  scope: AnalysisDomain
  staleDomains: AnalysisDomain[]
  acceptedNotesAtRisk: boolean
  manualLockedBlocksAtRisk: boolean
  /**
   * When true, callers must not invoke notes regenerate as a side-effect of this
   * upstream rerun. Accepted / manual content is preserved until an explicit note regen.
   */
  requireExplicitNoteRegen: boolean
  warnings: string[]
}

export function previewDownstreamStale(
  scope: AnalysisDomain,
  context: DownstreamStaleContext = {}
): DownstreamStalePreview {
  const staleDomains = [...DOWNSTREAM[scope]]
  const notesBecomeStale = staleDomains.includes('notes') || scope === 'notes'
  const acceptedNotesAtRisk = Boolean(context.hasAcceptedNotes && notesBecomeStale)
  const manualLockedBlocksAtRisk = Boolean(context.hasManualLockedBlocks && notesBecomeStale)
  const requireExplicitNoteRegen =
    scope !== 'notes' && (acceptedNotesAtRisk || manualLockedBlocksAtRisk)

  const warnings: string[] = []
  if (staleDomains.length > 0) {
    warnings.push(
      `Regenerating ${scope} will mark downstream analysis as stale: ${staleDomains.join(', ')}.`
    )
  }
  if (acceptedNotesAtRisk) {
    warnings.push(
      'Accepted reviewed notes will not be replaced. Explicit note regeneration is required if you want a new draft.'
    )
  }
  if (manualLockedBlocksAtRisk) {
    warnings.push(
      'Manual locked note blocks are preserved. Upstream rerun will not overwrite them.'
    )
  }
  if (requireExplicitNoteRegen) {
    warnings.push('Note content stays as-is unless you explicitly regenerate notes.')
  }

  return {
    scope,
    staleDomains,
    acceptedNotesAtRisk,
    manualLockedBlocksAtRisk,
    requireExplicitNoteRegen,
    warnings
  }
}
