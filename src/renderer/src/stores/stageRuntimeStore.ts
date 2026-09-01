import { create } from 'zustand'
import type { StageRuntimeSnapshot } from '../../../shared/stageRuntime'
import { DEFAULT_STAGE_COUNTDOWN } from '../../../shared/stageTimers'

const DEFAULT_SNAPSHOT: StageRuntimeSnapshot = {
  countdown: { ...DEFAULT_STAGE_COUNTDOWN },
  countdownDisplay: { isActive: false, secondsLeft: 0, state: 'idle' },
  message: null,
  serviceMs: null,
  updatedAtMs: 0
}

export type StageRuntimeState = StageRuntimeSnapshot & { hydrated: boolean }

export const useStageRuntimeStore = create<StageRuntimeState>(() => ({
  ...DEFAULT_SNAPSHOT,
  hydrated: false
}))

export function applyStageRuntimeSnapshot(snapshot: StageRuntimeSnapshot): void {
  useStageRuntimeStore.setState({ ...snapshot, hydrated: true })
}
