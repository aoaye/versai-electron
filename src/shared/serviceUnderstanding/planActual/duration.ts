import type { PlanActualAlignmentPolicy } from './policy'
import type { AlignmentObservation } from './types'

/**
 * Derive SHORTER/LONGER only when both durations are known.
 * Never invent a planned duration. Otherwise leave MATCHED/REORDERED unchanged.
 */
export function deriveDurationObservation(
  observation: AlignmentObservation,
  plannedDurationUs: number | null,
  actualDurationUs: number | null,
  policy: Pick<PlanActualAlignmentPolicy, 'durationRatioThreshold'>
): AlignmentObservation {
  if (observation !== 'MATCHED' && observation !== 'REORDERED') {
    return observation
  }
  if (
    plannedDurationUs == null ||
    actualDurationUs == null ||
    plannedDurationUs <= 0 ||
    actualDurationUs < 0
  ) {
    return observation
  }

  const ratio = actualDurationUs / plannedDurationUs
  if (Math.abs(ratio - 1) <= policy.durationRatioThreshold) {
    return observation
  }
  return ratio < 1 ? 'SHORTER' : 'LONGER'
}
