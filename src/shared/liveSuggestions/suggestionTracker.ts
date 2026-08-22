import type { RetrievalCandidate } from '../retrieval/fusion'
import type { SuggestionCardModel, SuggestionTrackerSnapshot } from './types'

export interface SuggestionTrackerConfig {
  promoteThreshold: number
  removeThreshold: number
  smoothingAlpha: number
  minDwellMs: number
  incumbencyBand: number
  maxVisible: number
}

export const DEFAULT_SUGGESTION_TRACKER_CONFIG: SuggestionTrackerConfig = {
  promoteThreshold: 0.018,
  removeThreshold: 0.01,
  smoothingAlpha: 0.35,
  minDwellMs: 2500,
  incumbencyBand: 0.004,
  maxVisible: 5
}

interface RefState {
  canonicalVerseId: string
  spanEndVerseId: string
  smoothedScore: number
  visible: boolean
  promotedAtMs: number | null
  lastSeenMs: number
  rank: number
}

export interface SuggestionTrackerClock {
  nowMs(): number
}

export interface SuggestionTrackerInput {
  candidates: readonly RetrievalCandidate[]
  referenceLabels?: Readonly<Record<string, string>>
  snippets?: Readonly<Record<string, string>>
}

/**
 * Temporal ranking with hysteresis and dwell (VRS-144).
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
      const prev = this.byRef.get(key)
      const smoothed = prev
        ? prev.smoothedScore * (1 - this.config.smoothingAlpha) +
          candidate.score * this.config.smoothingAlpha
        : candidate.score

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
        visible,
        promotedAtMs,
        lastSeenMs: now,
        rank: 0
      })
    }

    for (const [key, state] of [...this.byRef.entries()]) {
      if (seen.has(key)) continue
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

    const ranked = [...this.byRef.values()]
      .filter((s) => s.visible)
      .sort((a, b) => {
        const scoreDiff = b.smoothedScore - a.smoothedScore
        if (Math.abs(scoreDiff) < this.config.incumbencyBand) {
          return (
            (a.promotedAtMs ?? Number.POSITIVE_INFINITY) -
            (b.promotedAtMs ?? Number.POSITIVE_INFINITY)
          )
        }
        return scoreDiff
      })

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
        visible: true,
        promotedAtMs: state.promotedAtMs,
        dwellRemainingMs:
          state.promotedAtMs == null
            ? 0
            : Math.max(0, this.config.minDwellMs - (now - state.promotedAtMs))
      }))
  }
}
