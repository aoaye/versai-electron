import { TIMELINE_CONFIG_VERSION, TIMELINE_FEATURE_ID, TIMELINE_TASK_ID } from './types'

/**
 * Tip ordering when two SERVICE_PHASE_CHANGED tips share the same startServiceUs.
 * Ascending sequence is the deterministic tie-break (matches event append order).
 */
export type ServiceTimelineTipOrder = 'startUs_then_sequence'

export interface ServiceTimelinePolicy {
  featureId: typeof TIMELINE_FEATURE_ID
  taskId: typeof TIMELINE_TASK_ID
  configVersion: string
  /**
   * Minimum explicit clock/coverage gap duration (µs) to emit as GAP /
   * CLOCK_DISCONTINUITY. Shorter gaps are omitted from the segment list (phase
   * intervals are still cut so named phases never fill-forward across them).
   */
  minGapUs: number
  tipOrder: ServiceTimelineTipOrder
}

export const DEFAULT_SERVICE_TIMELINE_POLICY: ServiceTimelinePolicy = {
  featureId: TIMELINE_FEATURE_ID,
  taskId: TIMELINE_TASK_ID,
  configVersion: TIMELINE_CONFIG_VERSION,
  /** Emit every explicit gap; callers can raise this to suppress noise. */
  minGapUs: 0,
  tipOrder: 'startUs_then_sequence'
}

export function mergeServiceTimelinePolicy(
  overrides?: Partial<ServiceTimelinePolicy>
): ServiceTimelinePolicy {
  return { ...DEFAULT_SERVICE_TIMELINE_POLICY, ...overrides }
}
