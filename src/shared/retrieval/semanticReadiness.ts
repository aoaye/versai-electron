/**
 * Live/manual semantic readiness and search outcomes (VRS-316).
 * Coarse indexReady/modelInstalled signals map into operator-visible states.
 */

export const SEMANTIC_READINESS_POLICY_VERSION = 'v1' as const

/** Preflight state of the semantic index/model path. */
export type SemanticReadiness =
  | 'ready'
  | 'unavailable'
  | 'building'
  | 'incompatible'
  | 'corrupt'
  | 'failed'

/**
 * Per-search semantic path outcome.
 * `included` means hits (possibly empty) were fused; other values omit semantic hits.
 */
export type SemanticOutcome =
  | 'included'
  | 'reference_resolved'
  | 'wording_resolved'
  | 'ambiguous_wording'
  | 'reported_wording'
  | 'unavailable'
  | 'building'
  | 'timed_out'
  | 'failed'
  | 'incompatible'
  | 'corrupt'
  | 'stale'

export interface SemanticReadinessSnapshot {
  readiness: SemanticReadiness
  modelId: string | null
  indexReady: boolean
  modelInstalled: boolean
  artifactsInstalled: boolean
  phase: string | null
  reason: string | null
}

export interface SemanticPartialState {
  /** True when semantic hits were omitted from fusion. */
  semantic: boolean
  semanticOutcome: SemanticOutcome
}

export function emptySemanticPartial(included = true): SemanticPartialState {
  return {
    semantic: !included,
    semanticOutcome: included ? 'included' : 'unavailable'
  }
}

export function mapInstallPhaseToReadiness(input: {
  modelInstalled: boolean
  indexReady: boolean
  artifactsInstalled: boolean
  phase?: string | null
  lastError?: string | null
}): SemanticReadiness {
  const phase = (input.phase ?? '').toLowerCase()
  if (phase === 'error' || input.lastError) {
    const message = (input.lastError ?? '').toLowerCase()
    if (message.includes('corrupt') || message.includes('checksum')) return 'corrupt'
    if (message.includes('incompatible') || message.includes('mismatch')) return 'incompatible'
    return 'failed'
  }
  if (
    phase === 'downloading' ||
    phase === 'verifying' ||
    phase === 'installing' ||
    phase === 'building' ||
    phase === 'indexing'
  ) {
    return 'building'
  }
  if (!input.modelInstalled) return 'unavailable'
  if (!input.indexReady) {
    return input.artifactsInstalled ? 'building' : 'unavailable'
  }
  return 'ready'
}

export function readinessToOutcome(readiness: SemanticReadiness): SemanticOutcome {
  switch (readiness) {
    case 'ready':
      return 'included'
    case 'unavailable':
      return 'unavailable'
    case 'building':
      return 'building'
    case 'incompatible':
      return 'incompatible'
    case 'corrupt':
      return 'corrupt'
    case 'failed':
      return 'failed'
  }
}

export function outcomeOmitsSemantic(outcome: SemanticOutcome): boolean {
  return (
    outcome !== 'included' &&
    outcome !== 'reference_resolved' &&
    outcome !== 'wording_resolved' &&
    outcome !== 'ambiguous_wording' &&
    outcome !== 'reported_wording'
  )
}

export function describeSemanticOutcome(outcome: SemanticOutcome): string {
  switch (outcome) {
    case 'wording_resolved':
      return 'Matched scripture wording'
    case 'reported_wording':
      return 'Quoted wording mentioned in context'
    case 'ambiguous_wording':
      return 'Wording occurs in several passages'
    case 'reference_resolved':
      return 'Exact scripture reference resolved'
    case 'included':
      return 'Semantic results included'
    case 'unavailable':
      return 'Semantic index unavailable'
    case 'building':
      return 'Semantic index building'
    case 'timed_out':
      return 'Semantic search timed out'
    case 'failed':
      return 'Semantic search failed'
    case 'incompatible':
      return 'Semantic index incompatible'
    case 'corrupt':
      return 'Semantic artifact corrupt'
    case 'stale':
      return 'Semantic enrichment discarded (stale)'
  }
}
