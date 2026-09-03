import { PLAN_ACTUAL_CONFIG_VERSION, PLAN_ACTUAL_FEATURE_ID, PLAN_ACTUAL_TASK_ID } from './types'

export interface PlanActualAlignmentPolicy {
  featureId: typeof PLAN_ACTUAL_FEATURE_ID
  taskId: typeof PLAN_ACTUAL_TASK_ID
  configVersion: string
  /**
   * Relative duration deviation threshold for SHORTER/LONGER.
   * E.g. 0.2 means |actual/planned - 1| > 20% flips observation.
   */
  durationRatioThreshold: number
  /** Confidence assigned to stable-ID matches. */
  stableIdConfidence: number
  /** Confidence assigned to unique title+type matches. */
  titleTypeConfidence: number
  /** Confidence for operator-confirmed pairs. */
  confirmConfidence: number
}

export const DEFAULT_PLAN_ACTUAL_POLICY: PlanActualAlignmentPolicy = {
  featureId: PLAN_ACTUAL_FEATURE_ID,
  taskId: PLAN_ACTUAL_TASK_ID,
  configVersion: PLAN_ACTUAL_CONFIG_VERSION,
  durationRatioThreshold: 0.2,
  stableIdConfidence: 0.95,
  titleTypeConfidence: 0.7,
  confirmConfidence: 1
}

export function mergePlanActualPolicy(
  overrides?: Partial<PlanActualAlignmentPolicy>
): PlanActualAlignmentPolicy {
  return { ...DEFAULT_PLAN_ACTUAL_POLICY, ...overrides }
}
