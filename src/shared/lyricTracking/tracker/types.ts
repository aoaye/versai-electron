import type { LyricMatchEvidence } from '../evidence/types'

export const LYRIC_TRACKER_POLICY_VERSION = 1 as const

export type LyricTrackerMode =
  | 'IDLE'
  | 'TRACKING'
  | 'AD_LIB'
  | 'INSTRUMENTAL'
  | 'UNCERTAIN'
  | 'REACQUIRING'

export type LyricTrackerTransitionReason =
  | 'reset'
  | 'song_revision'
  | 'end_song'
  | 'enter_tracking'
  | 'leave_tracking'
  | 'dwell_hold'
  | 'ad_lib'
  | 'instrumental'
  | 'uncertain'
  | 'reacquiring'
  | 'reacquired'
  | 'manual_anchor'
  | 'anchor_expired'
  | 'ignored_out_of_order'
  | 'ignored_empty'

export interface LyricTrackerAnchor {
  tMs: number
  occurrenceId: string
  slideId: string
  lineId: string
  source: 'evidence' | 'manual'
  confidence: number
}

export interface LyricPredictedNext {
  occurrenceId: string
  score: number
}

export interface LyricTrackerSnapshot {
  tMs: number
  mode: LyricTrackerMode
  sourceRevision: string | null
  occurrenceId: string | null
  slideId: string | null
  lineId: string | null
  confidence: number
  dwellMs: number
  lastConfidentAnchor: LyricTrackerAnchor | null
  transitionReason: LyricTrackerTransitionReason | null
  evidenceSummary: {
    topContentScore: number
    candidateCount: number
    usedProvisional: boolean
  }
  predictedNext: LyricPredictedNext[]
  policyVersion: typeof LYRIC_TRACKER_POLICY_VERSION
}

export interface LyricTrackerTransition {
  from: LyricTrackerMode
  to: LyricTrackerMode
  reason: LyricTrackerTransitionReason
  tMs: number
  policyVersion: typeof LYRIC_TRACKER_POLICY_VERSION
}

export type LyricTrackerCommand =
  | {
      type: 'reset'
      tMs: number
      sourceRevision: string
    }
  | {
      type: 'song_revision'
      tMs: number
      sourceRevision: string
    }
  | {
      type: 'end_song'
      tMs: number
    }
  | {
      type: 'evidence'
      tMs: number
      evidence: LyricMatchEvidence[]
    }
  | {
      type: 'silence_start'
      tMs: number
    }
  | {
      type: 'silence_end'
      tMs: number
    }
  | {
      type: 'manual_anchor'
      tMs: number
      occurrenceId?: string
      slideId?: string
      lineId?: string
    }
  | {
      type: 'interrupt'
      tMs: number
    }

export interface LyricTrackerApplyResult {
  snapshot: LyricTrackerSnapshot
  transition: LyricTrackerTransition | null
}
