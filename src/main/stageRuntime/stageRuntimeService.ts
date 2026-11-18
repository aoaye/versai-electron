import { BrowserWindow } from 'electron'
import {
  applyStageCountdownCommand,
  computeCountdownDisplay,
  DEFAULT_STAGE_COUNTDOWN,
  type StageCountdown,
  type StageCountdownCommand
} from '../../shared/stageTimers'
import {
  applyStageMessageCommand,
  type StageMessageCommand,
  type StageOperatorMessage
} from '../../shared/stageMessages'
import type { StageRuntimeSnapshot } from '../../shared/stageRuntime'
import { getServiceClockSnapshot } from '../serviceEvents/serviceClock'
import { getMainWindow } from '../windowManager'

export type { StageRuntimeSnapshot }

let countdown: StageCountdown = { ...DEFAULT_STAGE_COUNTDOWN }
let message: StageOperatorMessage | null = null

function nowServiceMs(): number | null {
  return getServiceClockSnapshot().serviceMs
}

function nowTimerMs(): number {
  return Date.now()
}

function buildSnapshot(): StageRuntimeSnapshot {
  const serviceMs = nowServiceMs()
  const timerMs = nowTimerMs()
  return {
    countdown,
    countdownDisplay: computeCountdownDisplay(countdown, timerMs),
    message,
    serviceMs,
    updatedAtMs: timerMs
  }
}

function publish(): StageRuntimeSnapshot {
  const snap = buildSnapshot()
  const main = getMainWindow()
  if (main && !main.isDestroyed()) {
    main.webContents.send('stageRuntime:changed', snap)
  }
  return snap
}

export function getStageRuntimeSnapshot(): StageRuntimeSnapshot {
  return buildSnapshot()
}

export function applyStageRuntimeCountdown(command: StageCountdownCommand): StageRuntimeSnapshot {
  countdown = applyStageCountdownCommand(countdown, command, nowTimerMs())
  return publish()
}

export function applyStageRuntimeMessage(command: StageMessageCommand): StageRuntimeSnapshot {
  const prev = message
  message = applyStageMessageCommand(message, command, nowTimerMs())
  if (command.type === 'clear_expired' && message === prev) {
    return buildSnapshot()
  }
  return publish()
}

/** Tick expired messages without operator action. */
export function pruneStageRuntime(): StageRuntimeSnapshot {
  const prev = message
  message = applyStageMessageCommand(message, { type: 'clear_expired' }, nowTimerMs())
  if (message !== prev) {
    return publish()
  }
  return buildSnapshot()
}

/** For tests. */
export function resetStageRuntimeForTests(): void {
  countdown = { ...DEFAULT_STAGE_COUNTDOWN }
  message = null
}

export function isOperatorWebContents(contents: Electron.WebContents): boolean {
  const main = getMainWindow()
  return Boolean(main && !main.isDestroyed() && contents.id === main.webContents.id)
}

export function isStageRouteWebContents(contents: Electron.WebContents): boolean {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.webContents.id === contents.id) {
      const url = win.webContents.getURL()
      return url.includes('stage.html')
    }
  }
  return false
}
