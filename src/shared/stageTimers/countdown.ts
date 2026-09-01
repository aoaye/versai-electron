import type {
  StageCountdown,
  StageCountdownCommand,
  StageCountdownDisplay,
  StageCountdownOverrunPolicy
} from './types'

export const DEFAULT_STAGE_COUNTDOWN: StageCountdown = {
  id: 'stage-countdown:primary',
  label: 'Countdown',
  durationSec: 300,
  state: 'idle',
  startedAtServiceMs: null,
  pausedRemainingSec: null,
  overrunPolicy: 'count_up'
}

export function computeCountdownDisplay(
  countdown: StageCountdown,
  nowServiceMs: number | null
): StageCountdownDisplay {
  if (countdown.state === 'idle' || countdown.state === 'expired') {
    return { isActive: false, secondsLeft: 0, state: countdown.state }
  }

  if (countdown.state === 'paused') {
    const sec = countdown.pausedRemainingSec ?? 0
    return {
      isActive: sec !== 0 || countdown.overrunPolicy === 'count_up',
      secondsLeft: sec,
      state: 'paused'
    }
  }

  if (countdown.startedAtServiceMs == null || nowServiceMs == null) {
    return { isActive: false, secondsLeft: 0, state: countdown.state }
  }

  const elapsedSec = Math.floor((nowServiceMs - countdown.startedAtServiceMs) / 1000)
  const remaining = countdown.durationSec - elapsedSec

  if (remaining > 0) {
    return { isActive: true, secondsLeft: remaining, state: 'running' }
  }

  if (countdown.overrunPolicy === 'count_up') {
    return { isActive: true, secondsLeft: remaining, state: 'running' }
  }

  return { isActive: false, secondsLeft: 0, state: 'expired' }
}

export function applyStageCountdownCommand(
  countdown: StageCountdown,
  command: StageCountdownCommand,
  nowServiceMs: number | null
): StageCountdown {
  const display = computeCountdownDisplay(countdown, nowServiceMs)

  switch (command.type) {
    case 'start': {
      const durationSec = command.durationSec ?? countdown.durationSec
      return {
        ...countdown,
        label: command.label ?? countdown.label,
        durationSec,
        state: nowServiceMs == null ? 'idle' : 'running',
        startedAtServiceMs: nowServiceMs,
        pausedRemainingSec: null
      }
    }
    case 'pause': {
      if (countdown.state !== 'running') return countdown
      return {
        ...countdown,
        state: 'paused',
        pausedRemainingSec: display.secondsLeft,
        startedAtServiceMs: null
      }
    }
    case 'resume': {
      if (countdown.state !== 'paused' || nowServiceMs == null) return countdown
      const remaining = countdown.pausedRemainingSec ?? countdown.durationSec
      return {
        ...countdown,
        state: 'running',
        durationSec: remaining > 0 ? remaining : countdown.durationSec,
        startedAtServiceMs: nowServiceMs,
        pausedRemainingSec: null
      }
    }
    case 'add': {
      if (countdown.state === 'running') {
        return { ...countdown, durationSec: countdown.durationSec + command.seconds }
      }
      if (countdown.state === 'paused') {
        return {
          ...countdown,
          pausedRemainingSec: (countdown.pausedRemainingSec ?? 0) + command.seconds,
          durationSec: countdown.durationSec + command.seconds
        }
      }
      return { ...countdown, durationSec: countdown.durationSec + command.seconds }
    }
    case 'subtract': {
      if (countdown.state === 'paused') {
        return {
          ...countdown,
          pausedRemainingSec: Math.max(0, (countdown.pausedRemainingSec ?? 0) - command.seconds)
        }
      }
      return {
        ...countdown,
        durationSec: Math.max(0, countdown.durationSec - command.seconds)
      }
    }
    case 'reset':
      return {
        ...countdown,
        state: 'idle',
        startedAtServiceMs: null,
        pausedRemainingSec: null
      }
    case 'clear':
      return { ...DEFAULT_STAGE_COUNTDOWN, overrunPolicy: countdown.overrunPolicy }
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}

export function normalizeOverrunPolicy(raw: unknown): StageCountdownOverrunPolicy {
  return raw === 'stop_at_zero' ? 'stop_at_zero' : 'count_up'
}
