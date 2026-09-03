import {
  SPOKEN_TEACHING_PHASES,
  TOPIC_CONFIG_VERSION,
  TOPIC_FEATURE_ID,
  TOPIC_TASK_ID,
  type SpokenTeachingPhase
} from './types'

export interface TopicDetectionPolicy {
  featureId: typeof TOPIC_FEATURE_ID
  taskId: typeof TOPIC_TASK_ID
  configVersion: string
  /** Fixed window size in service µs for transcript aggregation. */
  windowSizeServiceUs: number
  /** Minimum occurrence duration before emit (µs). */
  minOccurrenceDurationUs: number
  /** Minimum concatenated text length to emit UNCLASSIFIED instead of abstaining. */
  minTextLengthForUnclassified: number
  /** Minimum taxonomy keyword score (0..1) to accept a classified label. */
  taxonomyHitThreshold: number
  /** Optional embedding cohesion: merge adjacent same-label windows when ≥ this. */
  cohesionMergeThreshold: number
  /** Optional embedding change: prefer split when cohesion to previous < this. */
  cohesionChangeThreshold: number
  /**
   * Max gap between same-taxonomy windows that still merge into one occurrence.
   * Larger gaps create a revisit occurrence.
   */
  mergeSameTaxonomyGapUs: number
  spokenTeachingPhases: readonly SpokenTeachingPhase[]
  /**
   * When true, host may call VRS-210 topic-consolidation (still retention-gated).
   * Default OFF — deterministic detector is the production path.
   */
  structuredConsolidationEnabled: boolean
  /** Minimum keyword hit count before a classified label is accepted. */
  minKeywordHits: number
  /** Confidence floor for keyword-only classified occurrences. */
  keywordConfidenceFloor: number
  /** Confidence for UNCLASSIFIED when text is sufficient but taxonomy is ambiguous. */
  unclassifiedConfidence: number
}

export const DEFAULT_TOPIC_POLICY: TopicDetectionPolicy = {
  featureId: TOPIC_FEATURE_ID,
  taskId: TOPIC_TASK_ID,
  configVersion: TOPIC_CONFIG_VERSION,
  windowSizeServiceUs: 60_000_000, // 60s
  minOccurrenceDurationUs: 10_000_000, // 10s
  minTextLengthForUnclassified: 40,
  taxonomyHitThreshold: 0.08,
  cohesionMergeThreshold: 0.75,
  cohesionChangeThreshold: 0.45,
  mergeSameTaxonomyGapUs: 30_000_000, // 30s
  spokenTeachingPhases: SPOKEN_TEACHING_PHASES,
  structuredConsolidationEnabled: false,
  minKeywordHits: 2,
  keywordConfidenceFloor: 0.55,
  unclassifiedConfidence: 0.35
}

export function mergeTopicPolicy(overrides?: Partial<TopicDetectionPolicy>): TopicDetectionPolicy {
  return { ...DEFAULT_TOPIC_POLICY, ...overrides }
}
