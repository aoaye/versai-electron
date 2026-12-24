import { compareCanonicalIds } from '../retrieval/canonicalRef'
import type { RetrievalCandidate } from '../retrieval/fusion'
import {
  computePromotionScore,
  DEFAULT_PROMOTION_TRACKER_THRESHOLDS,
  PROMOTION_SCORE_POLICY_VERSION,
  type NormalizedPromotionScore,
  type PromotionQueryContext
} from './promotionScore'
import type { SuggestionCardModel, SuggestionTrackerSnapshot } from './types'

export interface SuggestionTrackerConfig {
  promoteThreshold: number
  removeThreshold: number
  smoothingAlpha: number
  minDwellMs: number
  incumbencyBand: number
  maxVisible: number
}

/** Defaults use [0, 1] promotion space (VRS-322), not raw RRF. */
export const DEFAULT_SUGGESTION_TRACKER_CONFIG: SuggestionTrackerConfig = {
  ...DEFAULT_PROMOTION_TRACKER_THRESHOLDS
}

interface RefState {
  canonicalVerseId: string
  spanEndVerseId: string
  smoothedScore: number
  rawRrfScore: number
  promotion: NormalizedPromotionScore | null
  lexicalOverlap?: number
  lexicalOverlapCount?: number
  hasLexical?: boolean
  verifiedWording?: boolean
  visible: boolean
  promotedAtMs: number | null
  lastSeenMs: number
  rank: number
}

function lexicalEvidenceScore(state: RefState): number {
  return (
    (state.verifiedWording ? 1000 : 0) +
    (state.hasLexical ? 100 : 0) +
    (state.lexicalOverlapCount ?? 0) * 10 +
    (state.lexicalOverlap ?? 0)
  )
}

export interface SuggestionTrackerClock {
  nowMs(): number
}

export interface SuggestionTrackerInput {
  candidates: readonly RetrievalCandidate[]
  referenceLabels?: Readonly<Record<string, string>>
  snippets?: Readonly<Record<string, string>>
  /** When set, overrides computed promotion for tests. */
  promotionByRef?: Readonly<Record<string, number>>
  rrfK?: number
  /** Optional query context for short-fragment gating (VRS-363). */
  queryContext?: PromotionQueryContext
}

/**
 * Temporal ranking with hysteresis and dwell (VRS-144).
 * Promotion thresholds apply to normalized promotion scores (VRS-322), not raw RRF.
 */
export class SuggestionTracker {
  private readonly config: SuggestionTrackerConfig
  private readonly clock: SuggestionTrackerClock
  private readonly byRef = new Map<string, RefState>()

  constructor(
    config: Partial<SuggestionTrackerConfig> = {},
    clock: SuggestionTrackerClock = { nowMs: () => Date.now() }
  ) {
    this.config = { ...DEFAULT_SUGGESTION_TRACKER_CONFIG, ...config }
    this.clock = clock
  }

  reset(): void {
    this.byRef.clear()
  }

  reanchor(): void {
    for (const state of this.byRef.values()) {
      state.smoothedScore *= 0.35
      if (state.smoothedScore < this.config.removeThreshold) {
        state.visible = false
      }
    }
  }

  ingest(input: SuggestionTrackerInput): SuggestionCardModel[] {
    const now = this.clock.nowMs()
    const seen = new Set<string>()

    for (const candidate of input.candidates) {
      const key = candidate.canonicalVerseId
      seen.add(key)
      const computed = computePromotionScore(candidate, {
        rrfK: input.rrfK,
        queryContext: input.queryContext
      })
      const override = input.promotionByRef?.[key]
      const promotion: NormalizedPromotionScore =
        override == null
          ? computed
          : {
              ...computed,
              value: override,
              reasons: [...computed.reasons, 'test_override']
            }
      const promotionValue = promotion.value
      const prev = this.byRef.get(key)
      // Weak neighbors from a previous utterance should not suppress a new,
      // independently promotable rank-one result. Continue smoothing visible cards.
      const smoothed =
        prev && (prev.visible || promotionValue < this.config.promoteThreshold)
          ? prev.smoothedScore * (1 - this.config.smoothingAlpha) +
            promotionValue * this.config.smoothingAlpha
          : promotionValue

      let visible = prev?.visible ?? false
      let promotedAtMs = prev?.promotedAtMs ?? null

      if (!visible && smoothed >= this.config.promoteThreshold) {
        visible = true
        promotedAtMs = now
      } else if (visible) {
        const dwellElapsed = promotedAtMs != null ? now - promotedAtMs : this.config.minDwellMs
        if (smoothed < this.config.removeThreshold && dwellElapsed >= this.config.minDwellMs) {
          visible = false
          promotedAtMs = null
        }
      }

      this.byRef.set(key, {
        canonicalVerseId: candidate.canonicalVerseId,
        spanEndVerseId: candidate.spanEndVerseId,
        smoothedScore: smoothed,
        rawRrfScore: candidate.score,
        promotion,
        lexicalOverlap: candidate.lexicalOverlap,
        lexicalOverlapCount: candidate.lexicalOverlapCount,
        hasLexical: candidate.sources.includes('lexical'),
        verifiedWording: candidate.verifiedWording,
        visible,
        promotedAtMs,
        lastSeenMs: now,
        rank: 0
      })
    }

    for (const [key, state] of [...this.byRef.entries()]) {
      if (seen.has(key)) continue
      // Recent cards have their own bounded UI history. Expire untouched scoring
      // state so a service cannot accumulate every verse it ever considered.
      if (now - state.lastSeenMs > 60_000) {
        this.byRef.delete(key)
        continue
      }
      const dwellElapsed =
        state.promotedAtMs != null ? now - state.promotedAtMs : this.config.minDwellMs
      if (state.visible && dwellElapsed >= this.config.minDwellMs) {
        state.smoothedScore *= 0.85
        if (state.smoothedScore < this.config.removeThreshold) {
          state.visible = false
          state.promotedAtMs = null
        }
      }
    }

    // Pairwise "close enough" comparisons cycle for A≈B≈C when A is far from C.
    // Anchor each band to its highest score before applying dwell preference.
    const ranked = [...this.byRef.values()].filter((s) => s.visible)
    const evidenceOrder = (a: RefState, b: RefState): number =>
      b.smoothedScore - a.smoothedScore ||
      lexicalEvidenceScore(b) - lexicalEvidenceScore(a) ||
      b.rawRrfScore - a.rawRrfScore ||
      compareCanonicalIds(a.canonicalVerseId, b.canonicalVerseId)
    ranked.sort(
      (a, b) =>
        Number(seen.has(b.canonicalVerseId)) - Number(seen.has(a.canonicalVerseId)) ||
        evidenceOrder(a, b)
    )
    for (let start = 0; start < ranked.length; ) {
      const leader = ranked[start]!
      let end = start + 1
      while (
        end < ranked.length &&
        seen.has(leader.canonicalVerseId) === seen.has(ranked[end]!.canonicalVerseId) &&
        leader.smoothedScore - ranked[end]!.smoothedScore < this.config.incumbencyBand
      )
        end++
      if (end > start + 1) {
        const band = ranked
          .slice(start, end)
          .sort(
            (a, b) =>
              (a.promotedAtMs ?? Infinity) - (b.promotedAtMs ?? Infinity) || evidenceOrder(a, b)
          )
        band.forEach((state, index) => {
          ranked[start + index] = state
        })
      }
      start = end
    }

    ranked.forEach((state, index) => {
      state.rank = index + 1
      this.byRef.set(state.canonicalVerseId, state)
    })

    const visible = ranked.slice(0, this.config.maxVisible)
    return visible.map((state) => {
      const dwellRemainingMs =
        state.promotedAtMs == null
          ? 0
          : Math.max(0, this.config.minDwellMs - (now - state.promotedAtMs))
      return {
        canonicalVerseId: state.canonicalVerseId,
        spanEndVerseId: state.spanEndVerseId,
        referenceLabel: input.referenceLabels?.[state.canonicalVerseId] ?? state.canonicalVerseId,
        snippet: input.snippets?.[state.canonicalVerseId] ?? '',
        score: state.smoothedScore,
        promotionPolicyVersion: PROMOTION_SCORE_POLICY_VERSION,
        rawRrfScore: state.rawRrfScore,
        visible: true,
        promotedAtMs: state.promotedAtMs,
        dwellRemainingMs
      }
    })
  }

  snapshot(): SuggestionTrackerSnapshot {
    const trackerByRef: SuggestionTrackerSnapshot['trackerByRef'] = {}
    for (const [key, state] of this.byRef.entries()) {
      trackerByRef[key] = {
        smoothedScore: state.smoothedScore,
        rawRrfScore: state.rawRrfScore,
        promotionValue: state.promotion?.value ?? state.smoothedScore,
        policyVersion: state.promotion?.policyVersion ?? PROMOTION_SCORE_POLICY_VERSION,
        reasons: state.promotion?.reasons ?? [],
        visible: state.visible,
        rank: state.rank,
        promotedAtMs: state.promotedAtMs,
        lastSeenMs: state.lastSeenMs
      }
    }
    return {
      cards: this.getSnapshotCards(),
      trackerByRef
    }
  }

  getSnapshotCards(): SuggestionCardModel[] {
    const now = this.clock.nowMs()
    return [...this.byRef.values()]
      .filter((s) => s.visible)
      .sort((a, b) => a.rank - b.rank || b.smoothedScore - a.smoothedScore)
      .slice(0, this.config.maxVisible)
      .map((state) => ({
        canonicalVerseId: state.canonicalVerseId,
        spanEndVerseId: state.spanEndVerseId,
        referenceLabel: state.canonicalVerseId,
        snippet: '',
        score: state.smoothedScore,
        promotionPolicyVersion: PROMOTION_SCORE_POLICY_VERSION,
        rawRrfScore: state.rawRrfScore,
        visible: true,
        promotedAtMs: state.promotedAtMs,
        dwellRemainingMs:
          state.promotedAtMs == null
            ? 0
            : Math.max(0, this.config.minDwellMs - (now - state.promotedAtMs))
      }))
  }
}
