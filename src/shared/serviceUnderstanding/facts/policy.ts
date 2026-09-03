import { FACTS_CONFIG_VERSION, FACTS_FEATURE_ID, FACTS_TASK_ID } from './types'
import { SPOKEN_TEACHING_PHASES, type SpokenTeachingPhase } from '../topic/types'

export interface FactExtractionPolicy {
  featureId: typeof FACTS_FEATURE_ID
  taskId: typeof FACTS_TASK_ID
  configVersion: string
  spokenTeachingPhases: readonly SpokenTeachingPhase[]
  /** Minimum exact-quote character length (inclusive). */
  minQuoteLength: number
  /** Maximum exact-quote character length. */
  maxQuoteLength: number
  /**
   * When true, host may call VRS-210 fact-extraction (still retention-gated).
   * Default OFF — deterministic extractors are the production path.
   */
  structuredExtractionEnabled: boolean
  /** Confidence for deterministic mentioned-scripture proposals. */
  mentionConfidence: number
  /** Confidence for exact-quote proposals. */
  quoteConfidence: number
  /** Confidence for decision / action proposals. */
  decisionActionConfidence: number
}

export const DEFAULT_FACT_POLICY: FactExtractionPolicy = {
  featureId: FACTS_FEATURE_ID,
  taskId: FACTS_TASK_ID,
  configVersion: FACTS_CONFIG_VERSION,
  spokenTeachingPhases: SPOKEN_TEACHING_PHASES,
  minQuoteLength: 8,
  maxQuoteLength: 500,
  structuredExtractionEnabled: false,
  mentionConfidence: 0.7,
  quoteConfidence: 0.85,
  decisionActionConfidence: 0.6
}

export function mergeFactPolicy(overrides?: Partial<FactExtractionPolicy>): FactExtractionPolicy {
  return { ...DEFAULT_FACT_POLICY, ...overrides }
}
