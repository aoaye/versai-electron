import type { StageOperatorMessage } from '../stageMessages'
import type { StageCountdown, StageCountdownDisplay } from '../stageTimers'

export type StageRuntimeSnapshot = {
  countdown: StageCountdown
  countdownDisplay: StageCountdownDisplay
  message: StageOperatorMessage | null
  serviceMs: number | null
  updatedAtMs: number
}
