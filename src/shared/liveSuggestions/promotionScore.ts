import type { RetrievalCandidate, RetrievalSource } from '../retrieval/fusion'
import { V1_LIVE_RETRIEVAL_PROFILE } from '../retrieval/retrievalProfile'
import type { SearchTriggerReason } from './types'

/** Versioned promotion policy — synthetic regression only (VRS-322). */
export const PROMOTION_SCORE_POLICY_VERSION = 'v1' as const

export const SHORT_FRAGMENT_MIN_WORDS = 4
export const UNCORROBORATED_SEMANTIC_PENALTY = 0.12
export const SEMANTIC_STRONG_SOLO_SCORE = 0.76
export const SEMANTIC_STRONG_MARGIN_SCORE = 0.68
export const SEMANTIC_STRONG_MARGIN_MIN = 0.06
const SHORT_FRAGMENT_SCORE_CAP = 0.48

export interface PromotionQueryContext {
  wordCount?: number
  triggerReason?: SearchTriggerReason
}

export interface PromotionMappingWeights {
  referenceWeight: number
  lexicalWeight: number
  semanticWeight: number
  agreementWeight: number
  rankDecaySlope: number
}

export const DEFAULT_PROMOTION_MAPPING: PromotionMappingWeights = {
  referenceWeight: 0.7,
  lexicalWeight: 0.4,
  semanticWeight: 0.6,
  agreementWeight: 0.15,
  rankDecaySlope: 0.35
}

/** Tracker defaults in [0, 1] promotion space (matches promotion-thresholds.v1.json). */
export const DEFAULT_PROMOTION_TRACKER_THRESHOLDS = {
  promoteThreshold: 0.55,
  removeThreshold: 0.35,
  smoothingAlpha: 0.35,
  minDwellMs: 2500,
  incumbencyBand: 0.05,
  maxVisible: 5
} as const

export interface RawFusionEvidence {
  rrfScore: number
  rrfK: number
  sources: RetrievalSource[]
  bestRankBySource: Partial<Record<RetrievalSource, number>>
  agreementCount: number
}

export interface PromotionEvidenceComponents {
  reference: number
  lexical: number
  semantic: number
  agreement: number
}

export interface NormalizedPromotionScore {
  policyVersion: typeof PROMOTION_SCORE_POLICY_VERSION
  /** Bounded [0, 1] promotion input — not raw RRF. */
  value: number
  components: PromotionEvidenceComponents
  raw: RawFusionEvidence
  reasons: string[]
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/** Rank decay for evidence strength — not a probability. */
export function rankEvidenceStrength(
  rank: number,
  slope = DEFAULT_PROMOTION_MAPPING.rankDecaySlope
): number {
  if (!Number.isFinite(rank) || rank < 1) return 0
  return clamp01(1 / (1 + (rank - 1) * slope))
}

function bestRanks(candidate: RetrievalCandidate): Partial<Record<RetrievalSource, number>> {
  if (candidate.sourceRanks && Object.keys(candidate.sourceRanks).length > 0) {
    return { ...candidate.sourceRanks }
  }
  // Fallback for tests/legacy payloads without ranks: treat each listed source as rank 1.
  const ranks: Partial<Record<RetrievalSource, number>> = {}
  for (const source of candidate.sources) {
    ranks[source] = 1
  }
  return ranks
}

export function computePromotionScore(
  candidate: RetrievalCandidate,
  options?: {
    rrfK?: number
    mapping?: Partial<PromotionMappingWeights>
    queryContext?: PromotionQueryContext
  }
): NormalizedPromotionScore {
  const mapping = { ...DEFAULT_PROMOTION_MAPPING, ...options?.mapping }
  const rrfK = options?.rrfK ?? V1_LIVE_RETRIEVAL_PROFILE.rrfK
  const ranks = bestRanks(candidate)
  const agreementCount = candidate.agreementCount ?? 0
  const reasons: string[] = []

  const hasReference = ranks.reference != null || candidate.sources.includes('reference')
  const reference = hasReference ? 1 : 0
  if (hasReference) reasons.push('explicit_reference')

  const lexicalRank = ranks.lexical
  const lexical =
    lexicalRank != null ? rankEvidenceStrength(lexicalRank, mapping.rankDecaySlope) : 0
  if (lexicalRank === 1) reasons.push('lexical_rank1')
  else if (lexicalRank != null && lexicalRank > 4) reasons.push('weak_lexical_rank')

  const semanticRank = ranks.semantic
  const semantic =
    semanticRank != null ? rankEvidenceStrength(semanticRank, mapping.rankDecaySlope) : 0
  if (semanticRank === 1) reasons.push('semantic_rank1')
  else if (semanticRank != null && semanticRank > 4) reasons.push('weak_semantic_rank')

  const semanticStrongMarginBoost =
    semanticRank === 1 &&
    ((candidate.semanticScore ?? 0) >= SEMANTIC_STRONG_SOLO_SCORE ||
      ((candidate.semanticScore ?? 0) >= SEMANTIC_STRONG_MARGIN_SCORE &&
        (candidate.semanticMargin ?? 0) >= SEMANTIC_STRONG_MARGIN_MIN))
      ? 0.15
      : 0
  if (semanticStrongMarginBoost > 0) reasons.push('semantic_strong_margin')

  const semanticOverlapBoost =
    semanticRank != null &&
    semanticRank <= 2 &&
    (candidate.lexicalOverlapCount ?? 0) >= 3 &&
    (candidate.lexicalOverlap ?? 0) >= 0.45
      ? 0.2 * clamp01(candidate.lexicalOverlap ?? 0)
      : 0
  if (semanticOverlapBoost > 0) reasons.push('semantic_lexical_overlap')

  const isWeakUncorroboratedSemantic =
    !hasReference &&
    lexicalRank == null &&
    !candidate.verifiedWording &&
    candidate.semanticScore != null &&
    semanticStrongMarginBoost === 0 &&
    semanticOverlapBoost === 0
  if (isWeakUncorroboratedSemantic) reasons.push('weak_uncorroborated_semantic')

  const agreement = agreementCount > 1 ? clamp01((agreementCount - 1) / 2) : 0
  if (agreementCount > 1) reasons.push('multi_source_agreement')

  if (candidate.verifiedWording) reasons.push('verified_wording')
  let value = clamp01(
    // A verified literal match supplies at least the same promotion evidence as
    // an explicit citation. Remaining sources keep their ordinary rank weights.
    (candidate.verifiedWording
      ? Math.max(mapping.referenceWeight, mapping.lexicalWeight * lexical)
      : mapping.lexicalWeight * lexical) +
      mapping.referenceWeight * reference +
      mapping.semanticWeight * semantic +
      mapping.agreementWeight * agreement +
      semanticStrongMarginBoost +
      semanticOverlapBoost -
      (isWeakUncorroboratedSemantic ? UNCORROBORATED_SEMANTIC_PENALTY : 0)
  )

  const queryWordCount = options?.queryContext?.wordCount
  const triggerReason = options?.queryContext?.triggerReason
  if (
    queryWordCount != null &&
    queryWordCount < SHORT_FRAGMENT_MIN_WORDS &&
    !hasReference &&
    !candidate.verifiedWording &&
    (triggerReason === 'meaningful_tokens' || semanticStrongMarginBoost === 0)
  ) {
    if (value > SHORT_FRAGMENT_SCORE_CAP) {
      value = SHORT_FRAGMENT_SCORE_CAP
      reasons.push('short_unverified_fragment')
    }
  }

  if (value < DEFAULT_PROMOTION_TRACKER_THRESHOLDS.promoteThreshold) {
    reasons.push('below_promote_threshold')
  } else {
    reasons.push('above_promote_threshold')
  }

  return {
    policyVersion: PROMOTION_SCORE_POLICY_VERSION,
    value,
    components: { reference, lexical, semantic, agreement },
    raw: {
      rrfScore: candidate.score,
      rrfK,
      sources: [...candidate.sources],
      bestRankBySource: ranks,
      agreementCount
    },
    reasons
  }
}

export const MAX_GROUP_CARDS = 2
export const GROUP_ALTERNATIVE_MIN_SCORE = 0.55
export const GROUP_ALTERNATIVE_MAX_MARGIN = 0.15

export interface SelectSuggestionGroupOptions {
  maxGroupCards?: number
  minAlternativeScore?: number
  maxMarginFromLeader?: number
}

/**
 * Selects up to `MAX_GROUP_CARDS` candidates for one utterance: the leader is always kept,
 * and secondary alternatives are included only when they clear the confidence floor and margin.
 */
export function selectSuggestionGroup<T extends { score: number }>(
  ranked: readonly T[],
  options: SelectSuggestionGroupOptions = {}
): T[] {
  if (ranked.length === 0) return []
  const maxGroupCards = Math.max(1, options.maxGroupCards ?? MAX_GROUP_CARDS)
  const minAlternativeScore = options.minAlternativeScore ?? GROUP_ALTERNATIVE_MIN_SCORE
  const maxMarginFromLeader = options.maxMarginFromLeader ?? GROUP_ALTERNATIVE_MAX_MARGIN

  const leader = ranked[0]!
  const selected: T[] = [leader]
  for (let i = 1; i < ranked.length && selected.length < maxGroupCards; i += 1) {
    const candidate = ranked[i]!
    if (
      candidate.score >= minAlternativeScore - 1e-9 &&
      leader.score - candidate.score <= maxMarginFromLeader + 1e-9
    ) {
      selected.push(candidate)
    }
  }
  return selected
}
