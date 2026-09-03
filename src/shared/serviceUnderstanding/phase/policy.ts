import { PHASE_RECOGNIZER_VERSION } from './types'

/** Pinned default profile (deterministic evidence; embeddings off). */
export const PHASE_RECOGNIZER_CONFIG_VERSION = 'phase-recognizer-v1-default' as const

/**
 * Docs / future profile id for an embedding-assisted recognizer.
 * Not wired in Slice C — synthetic corpus is keyword-heavy and showed no unique harness win.
 */
export const PHASE_RECOGNIZER_EMBEDDING_CONFIG_VERSION =
  'phase-recognizer-v1-embedding-unsupported' as const

export interface ServicePhasePolicy {
  recognizerVersion: typeof PHASE_RECOGNIZER_VERSION
  configVersion: string
  /** Minimum score to promote a named phase from UNCERTAIN / idle. */
  enterThreshold: number
  /** Current named phase is retained while its score stays at or above this. */
  leaveThreshold: number
  /** Minimum dwell on a named phase before an evidence-driven switch (µs). */
  minDwellUs: number
  /** When top two named candidates differ by less than this, abstain. */
  abstentionMargin: number
  /** Boost applied to the incumbent named phase score. */
  incumbencyBoost: number
  /** How long a manual operator anchor forces the phase (µs). */
  manualAnchorExpiryUs: number
  /**
   * When false (default), transcript embedding signals are never emitted even if a
   * scorer is injected — VRS-165 lyric semanticEnabled precedent.
   */
  embeddingEnabled: boolean
  /**
   * Scales cosine-like scorer output into an embeddingTerm signal weight.
   * Ignored when embeddingEnabled is false.
   */
  embeddingWeight: number
  maxHistoryEvents: number
  maxCandidateBuffer: number
}

export const DEFAULT_SERVICE_PHASE_POLICY: ServicePhasePolicy = {
  recognizerVersion: PHASE_RECOGNIZER_VERSION,
  configVersion: PHASE_RECOGNIZER_CONFIG_VERSION,
  enterThreshold: 0.42,
  leaveThreshold: 0.28,
  /** 2s — allows short_transition fixtures (~5s) while suppressing one-window flaps. */
  minDwellUs: 2_000_000,
  abstentionMargin: 0.08,
  incumbencyBoost: 0.1,
  manualAnchorExpiryUs: 120_000_000,
  embeddingEnabled: false,
  embeddingWeight: 0.12,
  maxHistoryEvents: 256,
  maxCandidateBuffer: 16
}

export function mergeServicePhasePolicy(
  overrides?: Partial<ServicePhasePolicy>
): ServicePhasePolicy {
  return { ...DEFAULT_SERVICE_PHASE_POLICY, ...overrides }
}
