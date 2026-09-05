/**
 * Time-coded cue sequences (VRS-236).
 * Scheduler ticks on the internal service clock only — external TC is observational.
 */

import type { ServiceTimeUs } from '../serviceClockMapping'
import type {
  ProductionCommandId,
  ProductionCueArmState,
  ProductionCueTrigger,
  ProductionTargetRef
} from '../productionControl/types'

export const TIMECODE_CUES_PROFILE_VERSION = 1 as const
export const TIMECODE_CUES_INTEGRATION_CAPABILITY = 'integration.timecode_cues' as const
/** Tick interval (~10 Hz) — analogous to lighting maxHz bound. */
export const TIMECODE_CUES_TICK_MS = 100 as const

export type CueLatePolicy = 'fire_within_grace' | 'skip' | 'cancel'
export type CueSeekPolicy = 'suppress_refire'
export type CueLossPolicy = 'suspend_sequence'
/** MVP: no multi-cue catch-up when resuming after loss/suspend. */
export type CueCatchUpPolicy = 'none'

export type CuePhase =
  | 'unavailable'
  | 'disabled'
  | 'disarmed'
  | 'armed'
  | 'chasing'
  | 'suspended'
  | 'failed'

/**
 * Sequence cue: ProductionCue fields plus per-cue late/seek/loss/grace policy.
 * Prefer wrapping over extending ProductionCue so VRS-230 stays policy-agnostic.
 */
export interface CueSequenceCue {
  id: string
  title: string
  commandId: ProductionCommandId
  params: Readonly<Record<string, unknown>>
  target: ProductionTargetRef
  trigger: ProductionCueTrigger
  armState: ProductionCueArmState
  idempotencyKey: string
  latePolicy: CueLatePolicy
  seekPolicy: CueSeekPolicy
  lossPolicy: CueLossPolicy
  graceUs: ServiceTimeUs
  catchUpPolicy: CueCatchUpPolicy
}

export interface CueSequence {
  sequenceId: string
  title: string
  /** True only after explicit arm for the current run — never auto-armed on load. */
  armed: boolean
  /** Run id bound at arm time; null when disarmed. */
  armedServiceRunId: string | null
  cues: CueSequenceCue[]
}

export interface TimecodeCuesProfile {
  version: typeof TIMECODE_CUES_PROFILE_VERSION
  enabled: boolean
  sequences: CueSequence[]
}

export interface TimecodeCuesSettings {
  /** Off by default — scheduler does not tick until enabled. */
  enabled: boolean
}

export function defaultTimecodeCuesSettings(): TimecodeCuesSettings {
  return { enabled: false }
}

export function normalizeTimecodeCuesSettings(raw: unknown): TimecodeCuesSettings {
  if (!raw || typeof raw !== 'object') return defaultTimecodeCuesSettings()
  const o = raw as Record<string, unknown>
  return { enabled: o.enabled === true }
}

export function emptyTimecodeCuesProfile(): TimecodeCuesProfile {
  return {
    version: TIMECODE_CUES_PROFILE_VERSION,
    enabled: false,
    sequences: []
  }
}

export interface TimecodeCuesRuntimeStatus {
  phase: CuePhase
  armed: boolean
  enabled: boolean
  suspended: boolean
  armedSequenceId: string | null
  armedServiceRunId: string | null
  /** Authoritative ACTIVE run from production snapshot — required to arm. */
  activeServiceRunId: string | null
  lastError: string | null
  lastServiceUs: ServiceTimeUs | null
}

export type CueSkipReason =
  | 'sequence_disarmed'
  | 'suspended'
  | 'not_due'
  | 'already_fired'
  | 'cancelled'
  | 'late_skip'
  | 'late_cancel'
  | 'late_beyond_grace'
  | 'mapped_uncertain'
  | 'mapped_missing'
  | 'catch_up_none'

export interface CueTickSkip {
  cueId: string
  reason: CueSkipReason
}

export interface CueTickResult {
  fires: CueSequenceCue[]
  skips: CueTickSkip[]
  /** When true, caller must suspend the sequence (loss / uncertainty). */
  suspend: boolean
  updatedCues: CueSequenceCue[]
}
