/**
 * Pure dependency preview for selective analysis reruns (VRS-226 / VRS-278).
 * Upstream regenerates never silently replace ACCEPTED notes or manual_locked blocks.
 * Speaker-dependent derivatives are handled separately by
 * {@link previewSpeakerDownstreamStale} so an assignment edit surfaces the
 * exact selectively-stale surface without borrowing the notes-scope semantics.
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

/**
 * Speaker-scope stale preview (VRS-278).
 *
 * When an assignment or turn edit changes speaker attribution, downstream
 * artifacts that quote or attribute speakers (notes, facts) may need a
 * rebuild — but the edit itself must never rewrite them. This preview reports
 * which analysis surfaces are now selectively stale so the UI can render a
 * warning and hand off to the existing rerun controls instead of silently
 * mutating notes/facts.
 */
export const SPEAKER_DOWNSTREAM_DOMAINS: readonly AnalysisDomain[] = ['facts', 'notes']

export type SpeakerStaleReason =
  | 'assignment_added'
  | 'assignment_corrected'
  | 'suggestion_accepted'
  | 'cluster_relabelled'
  | 'turn_split'
  | 'turn_merged'
  | 'turn_boundary_corrected'
  | 'turn_reassigned'

export interface SpeakerStalePreview {
  scope: 'speaker'
  reason: SpeakerStaleReason
  /** Analysis surfaces that may quote / attribute speakers. */
  staleDomains: AnalysisDomain[]
  acceptedNotesAtRisk: boolean
  manualLockedBlocksAtRisk: boolean
  warnings: string[]
}

export function previewSpeakerDownstreamStale(
  reason: SpeakerStaleReason,
  context: DownstreamStaleContext = {}
): SpeakerStalePreview {
  const staleDomains = [...SPEAKER_DOWNSTREAM_DOMAINS]
  const acceptedNotesAtRisk = Boolean(context.hasAcceptedNotes)
  const manualLockedBlocksAtRisk = Boolean(context.hasManualLockedBlocks)
  const warnings: string[] = [
    `Speaker edit (${reason}) — the following analyses may need a rerun to reflect the new attribution: ${staleDomains.join(', ')}.`,
    'Speaker edits never rewrite accepted notes or manual content. Regenerate deliberately from the review controls.'
  ]
  if (acceptedNotesAtRisk) {
    warnings.push('Accepted notes stay as-is until you explicitly regenerate notes.')
  }
  if (manualLockedBlocksAtRisk) {
    warnings.push('Manual locked note blocks are preserved.')
  }
  return {
    scope: 'speaker',
    reason,
    staleDomains,
    acceptedNotesAtRisk,
    manualLockedBlocksAtRisk,
    warnings
  }
}
