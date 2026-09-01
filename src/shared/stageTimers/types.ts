export type StageCountdownOverrunPolicy = 'stop_at_zero' | 'count_up'

export type StageCountdownState = 'idle' | 'running' | 'paused' | 'expired'

export interface StageCountdown {
  id: string
  label: string
  /** Total duration in seconds when started. */
  durationSec: number
  state: StageCountdownState
  /** Service ms when running segment started (VRS-174). */
  startedAtServiceMs: number | null
  /** Remaining seconds when paused. */
  pausedRemainingSec: number | null
  overrunPolicy: StageCountdownOverrunPolicy
}

export type StageCountdownCommand =
  | { type: 'start'; durationSec?: number; label?: string }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'add'; seconds: number }
  | { type: 'subtract'; seconds: number }
  | { type: 'reset' }
  | { type: 'clear' }

export type StageCountdownDisplay = {
  isActive: boolean
  /** Signed seconds; negative when overrun + count_up. */
  secondsLeft: number
  state: StageCountdownState
}
