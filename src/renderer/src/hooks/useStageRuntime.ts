import { useEffect } from 'react'
import { applyStageRuntimeSnapshot, useStageRuntimeStore } from '../stores/stageRuntimeStore'
import { recordStageOperatorAction } from '../live/serviceEventInstrumentation'

/** Hydrate operator Stage runtime (countdown + messages) from main process. */
export function useStageRuntime(): void {
  useEffect(() => {
    const api = window.api.stageRuntime
    if (!api) return

    void api.getSnapshot().then((res) => {
      if (res.success && res.data) applyStageRuntimeSnapshot(res.data)
    })

    const unsub = api.onChanged((snapshot) => {
      applyStageRuntimeSnapshot(snapshot)
    })

    return () => unsub()
  }, [])

  // Always tick serviceMs + prune expired messages — not only while countdown runs.
  useEffect(() => {
    const api = window.api.stageRuntime
    if (!api) return

    const id = window.setInterval(() => {
      void api.getSnapshot().then((res) => {
        if (res.success && res.data) applyStageRuntimeSnapshot(res.data)
      })
      void api.applyMessage({ type: 'clear_expired' })
    }, 1000)

    return () => window.clearInterval(id)
  }, [])
}

export function useStageTimerControls(): {
  isTimerActive: boolean
  countdownTimeLeft: number
  countdownDurationSec: number
  countdownState: 'idle' | 'running' | 'paused' | 'expired'
  startTimer: (durationSecs?: number) => void
  stopTimer: () => void
  resumeTimer: () => void
  addTimerSeconds: (seconds: number) => void
  subtractTimerSeconds: (seconds: number) => void
  resetTimer: () => void
  clearTimer: () => void
} {
  const countdown = useStageRuntimeStore((s) => s.countdown)
  const countdownDisplay = useStageRuntimeStore((s) => s.countdownDisplay)

  return {
    isTimerActive: countdownDisplay.isActive,
    countdownTimeLeft: countdownDisplay.secondsLeft,
    countdownDurationSec: countdown.durationSec,
    countdownState: countdownDisplay.state,
    startTimer: (durationSecs) => {
      void window.api.stageRuntime?.applyCountdown({
        type: 'start',
        durationSec: durationSecs
      })
      recordStageOperatorAction(
        'stage-timer',
        `start:${durationSecs ?? useStageRuntimeStore.getState().countdown.durationSec}`
      )
    },
    stopTimer: () => {
      void window.api.stageRuntime?.applyCountdown({ type: 'pause' })
      recordStageOperatorAction('stage-timer', 'pause')
    },
    resumeTimer: () => {
      void window.api.stageRuntime?.applyCountdown({ type: 'resume' })
      recordStageOperatorAction('stage-timer', 'resume')
    },
    addTimerSeconds: (seconds) => {
      void window.api.stageRuntime?.applyCountdown({ type: 'add', seconds })
      recordStageOperatorAction('stage-timer', `add:${seconds}`)
    },
    subtractTimerSeconds: (seconds) => {
      void window.api.stageRuntime?.applyCountdown({ type: 'subtract', seconds })
      recordStageOperatorAction('stage-timer', `subtract:${seconds}`)
    },
    resetTimer: () => {
      void window.api.stageRuntime?.applyCountdown({ type: 'reset' })
      recordStageOperatorAction('stage-timer', 'reset')
    },
    clearTimer: () => {
      void window.api.stageRuntime?.applyCountdown({ type: 'clear' })
      recordStageOperatorAction('stage-timer', 'clear')
    }
  }
}
