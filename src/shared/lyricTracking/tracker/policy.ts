import { LYRIC_TRACKER_POLICY_VERSION } from './types'

export interface LyricTrackerPolicy {
  policyVersion: typeof LYRIC_TRACKER_POLICY_VERSION
  /** Score required to enter TRACKING from non-tracking modes. */
  enterTrackingScore: number
  /** Score below which TRACKING leaves toward UNCERTAIN/AD_LIB. */
  leaveTrackingScore: number
  /** Minimum dwell in TRACKING before allowing a line change. */
  minDwellMs: number
  /** Boost for candidates at/after current occurrence parse index. */
  forwardPrior: number
  /** Boost for next identical definition occurrence (repeat chorus). */
  repeatPrior: number
  /** Maximum ordered-line steps allowed backward without reacquisition. */
  maxBackwardSteps: number
  /** Score to enter TRACKING from REACQUIRING via global evidence. */
  reacquireEnterScore: number
  /** Manual/evidence anchor incumbency boost while active. */
  anchorIncumbencyBoost: number
  /** How long a manual anchor boost remains active. */
  anchorExpiryMs: number
  /** Speech below leave threshold while anchored → AD_LIB. */
  adLibMaxScore: number
  maxHistoryEvents: number
  maxPendingCandidates: number
  maxPredictedNext: number
  /** Consecutive matching windows required for low-confidence cross-section jumps. Default 1. */
  crossSectionConfirmWindows: number
  /** Raw contentScore at or above which cross-section jumps commit in 1 window. Default 0.72. */
  crossSectionFastConfidence: number
}

export const DEFAULT_LYRIC_TRACKER_POLICY: LyricTrackerPolicy = {
  policyVersion: LYRIC_TRACKER_POLICY_VERSION,
  enterTrackingScore: 0.4,
  leaveTrackingScore: 0.28,
  minDwellMs: 400,
  forwardPrior: 0.08,
  repeatPrior: 0.12,
  maxBackwardSteps: 1,
  reacquireEnterScore: 0.45,
  anchorIncumbencyBoost: 0.15,
  anchorExpiryMs: 8000,
  adLibMaxScore: 0.25,
  maxHistoryEvents: 256,
  maxPendingCandidates: 16,
  maxPredictedNext: 3,
  crossSectionConfirmWindows: 1,
  crossSectionFastConfidence: 0.72
}

export function mergeLyricTrackerPolicy(
  overrides?: Partial<LyricTrackerPolicy>
): LyricTrackerPolicy {
  return { ...DEFAULT_LYRIC_TRACKER_POLICY, ...overrides }
}
