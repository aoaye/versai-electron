import { clockTarget } from '../../../../shared/runningOrder'
import React, { useState } from 'react'
import { ArrowCounterClockwise, Pause, Play, Plus, Timer, Trash, X } from '@phosphor-icons/react'
import { formatCountdownSeconds } from '../../../../shared/timeFormat'
import { Button, Input, Popover } from '../ui'

const BUILTIN_PRESET_SECONDS = new Set([300, 600])

function getPresetLabel(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  if (s === 0) return `${m}m`
  if (m === 0) return `${s}s`
  return `${m}m ${s}s`
}

export interface CountdownTimerPopoverProps {
  isTimerActive: boolean
  countdownTimeLeft: number
  /** Optional total duration (seconds) for progress bar calculation. */
  countdownDurationSec?: number
  /** Optional runtime state; defaults to active/idle derived from isTimerActive. */
  countdownState?: 'idle' | 'running' | 'paused' | 'expired'
  timerPresets: readonly number[]
  collapsed?: boolean
  onStartTimer: (seconds: number) => void
  onStopTimer: () => void
  onResumeTimer: () => void
  onAddTimerSeconds: (seconds: number) => void
  onSubtractTimerSeconds: (seconds: number) => void
  onResetTimer: () => void
  onClearTimer: () => void
  onRemoveTimerPreset: (seconds: number) => void
  onAddTimerPreset: (seconds: number) => void
  onNotify: (message: string, type?: 'success' | 'warning' | 'info' | 'danger') => void
}

export const CountdownTimerPopover: React.FC<CountdownTimerPopoverProps> = ({
  isTimerActive,
  countdownTimeLeft,
  countdownDurationSec,
  countdownState,
  timerPresets,
  collapsed = false,
  onStartTimer,
  onStopTimer,
  onResumeTimer,
  onAddTimerSeconds,
  onSubtractTimerSeconds,
  onResetTimer,
  onClearTimer,
  onRemoveTimerPreset,
  onAddTimerPreset,
  onNotify
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [target, setTarget] = useState('')
  const [customMin, setCustomMin] = useState('5')
  const [customSec, setCustomSec] = useState('0')
  const [trackedDurationSec, setTrackedDurationSec] = useState<number | null>(null)

  const effectiveState: 'idle' | 'running' | 'paused' =
    countdownState === 'running' || countdownState === 'paused'
      ? countdownState
      : countdownState === 'idle' || countdownState === 'expired'
        ? 'idle'
        : isTimerActive
          ? 'running'
          : 'idle'
  const isOvertime = isTimerActive && countdownTimeLeft < 0
  const totalDuration =
    countdownDurationSec && countdownDurationSec > 0
      ? countdownDurationSec
      : trackedDurationSec && trackedDurationSec > 0
        ? trackedDurationSec
        : null

  const progressPercent = isOvertime
    ? 100
    : isTimerActive && totalDuration
      ? Math.max(0, Math.min(100, Math.round((countdownTimeLeft / totalDuration) * 100)))
      : isTimerActive
        ? 100
        : 0

  const statusLabel = isOvertime
    ? 'Overtime'
    : effectiveState === 'running'
      ? 'Running'
      : effectiveState === 'paused'
        ? 'Paused'
        : 'Ready'

  const statusTone = isOvertime
    ? 'bg-status-recording/15 text-status-recording border-status-recording/30'
    : effectiveState === 'running'
      ? 'bg-status-live/15 text-status-live border-status-live/30'
      : effectiveState === 'paused'
        ? 'bg-banner-warning-bg text-banner-warning-fg border-banner-warning-border'
        : 'bg-background-secondary text-text-muted border-border-subtle'

  const parseCustomSeconds = (): number => {
    const m = parseInt(customMin, 10)
    const s = parseInt(customSec, 10)
    if ((Number.isNaN(m) && Number.isNaN(s)) || m < 0 || s < 0) return 0
    return (Number.isNaN(m) ? 0 : m) * 60 + (Number.isNaN(s) ? 0 : s)
  }

  const handleStartPreset = (seconds: number): void => {
    setTrackedDurationSec(seconds)
    onStartTimer(seconds)
    setIsOpen(false)
  }

  const handleStartCustom = (): void => {
    const totalSeconds = parseCustomSeconds()
    if (totalSeconds > 0) {
      setTrackedDurationSec(totalSeconds)
      onStartTimer(totalSeconds)
      setIsOpen(false)
    } else {
      onNotify('Please enter a duration greater than 0', 'danger')
    }
  }

  const handleSaveCustom = (): void => {
    const totalSeconds = parseCustomSeconds()
    if (totalSeconds > 0) {
      onAddTimerPreset(totalSeconds)
      onNotify('Preset saved!', 'success')
    } else {
      onNotify('Please enter a duration greater than 0', 'danger')
    }
  }

  return (
    <Popover
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="right"
      aria-label="Stage countdown"
      contentClassName="w-[272px] max-h-[75vh] overflow-y-auto p-sm flex flex-col gap-sm"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setIsOpen((open) => !open)}
          title="Stage countdown timer"
          aria-label="Stage countdown timer"
          aria-expanded={isOpen}
          className={`rounded-pill font-semibold flex items-center gap-xs transition-all duration-fast ${
            isTimerActive
              ? isOvertime
                ? 'text-status-recording bg-status-recording/10 font-bold'
                : 'text-status-live bg-background-secondary font-bold'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          <Timer size={13} weight="bold" />
          {!collapsed && (
            <span className="tabular-nums">
              {isTimerActive ? formatCountdownSeconds(countdownTimeLeft) : 'Timer'}
            </span>
          )}
        </Button>
      }
    >
      {/* Header + live digital readout */}
      <div className="rounded-md border border-border-subtle bg-background-secondary/70 p-xs flex flex-col gap-xs">
        <div className="flex items-center justify-between gap-xs">
          <span className="text-2xs font-bold text-text-muted uppercase tracking-wider">
            Stage countdown
          </span>
          <span
            data-testid="countdown-status-badge"
            className={`inline-flex items-center rounded-pill border px-xs py-[1px] text-2xs font-semibold ${statusTone}`}
          >
            {statusLabel}
          </span>
        </div>

        <p className="text-xs text-text-secondary">
          Shown here and on Stage confidence displays with a timer. Hidden from Audience and Stream.
        </p>
        <div
          data-testid="countdown-digital-readout"
          className={`text-2xl font-bold tabular-nums text-center tracking-tight leading-none py-2xs ${
            isOvertime
              ? 'text-status-recording'
              : isTimerActive
                ? 'text-text-primary'
                : 'text-text-muted'
          }`}
        >
          {formatCountdownSeconds(countdownTimeLeft)}
        </div>

        <div
          className="h-1.5 w-full rounded-pill bg-background-tertiary overflow-hidden"
          role="progressbar"
          aria-label="Countdown progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent}
        >
          <div
            className={`h-full rounded-pill transition-all duration-normal ${
              isOvertime ? 'bg-status-recording' : 'bg-action-primary'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-col gap-2xs">
        <div className="text-2xs font-bold text-text-muted uppercase tracking-wider">
          Quick Presets
        </div>
        <div className="flex flex-wrap gap-2xs">
          {timerPresets.map((seconds) => {
            const label = getPresetLabel(seconds)
            const isBuiltIn = BUILTIN_PRESET_SECONDS.has(seconds)
            return (
              <div
                key={seconds}
                className="inline-flex items-center rounded-pill border border-border-subtle bg-background-secondary/70 hover:bg-background-secondary transition-colors overflow-hidden"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleStartPreset(seconds)}
                  aria-label={`Start ${label} Timer`}
                  className={`h-6 rounded-none border-0 px-sm text-2xs font-semibold hover:bg-transparent ${
                    isBuiltIn ? 'rounded-pill' : 'rounded-l-pill pr-xs'
                  }`}
                >
                  {label}
                </Button>
                {!isBuiltIn && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      onRemoveTimerPreset(seconds)
                    }}
                    className="h-6 rounded-r-pill rounded-l-none border-0 px-1.5 text-text-muted hover:text-status-recording hover:bg-transparent"
                    title="Remove preset"
                    aria-label="Remove preset"
                  >
                    <Trash size={11} />
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex items-end gap-xs">
        <Input
          type="time"
          label="Count down to"
          inputSize="sm"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <Button
          size="sm"
          disabled={!target}
          onClick={() => {
            const now = Date.now()
            const end = clockTarget(target, now)
            if (
              new Date(end).getDate() !== new Date(now).getDate() &&
              !window.confirm('This time has passed. Count down to tomorrow?')
            )
              return
            onStartTimer(Math.ceil((end - now) / 1000))
            setIsOpen(false)
          }}
        >
          Start until
        </Button>
      </div>
      {/* Custom Duration */}
      <div className="flex flex-col gap-2xs border-t border-border-subtle pt-xs">
        <div className="text-2xs font-bold text-text-muted uppercase tracking-wider">
          Custom Duration
        </div>
        <div className="flex items-center gap-xs">
          <div className="flex flex-1 items-center gap-2xs">
            <Input
              type="number"
              min="0"
              max="599"
              inputSize="xs"
              value={customMin}
              onChange={(e) => setCustomMin(e.target.value)}
              className="bg-background text-center tabular-nums"
              placeholder="Min"
              aria-label="Custom timer minutes"
            />
            <span className="text-2xs font-semibold text-text-muted">m</span>
          </div>
          <span aria-hidden="true" className="text-xs font-bold text-text-muted">
            :
          </span>
          <div className="flex flex-1 items-center gap-2xs">
            <Input
              type="number"
              min="0"
              max="59"
              inputSize="xs"
              value={customSec}
              onChange={(e) => setCustomSec(e.target.value)}
              className="bg-background text-center tabular-nums"
              placeholder="Sec"
              aria-label="Custom timer seconds"
            />
            <span className="text-2xs font-semibold text-text-muted">s</span>
          </div>
        </div>
        <div className="flex gap-xs">
          <Button
            type="button"
            variant="primary"
            size="xs"
            onClick={handleStartCustom}
            className="flex-1"
          >
            <Play size={11} weight="fill" />
            Start
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={handleSaveCustom}
            className="flex-1"
          >
            <Plus size={11} weight="bold" />
            Save
          </Button>
        </div>
      </div>

      {/* Transport Bar */}
      <div className="flex flex-col gap-2xs border-t border-border-subtle pt-xs">
        <div className="grid grid-cols-2 gap-2xs">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => {
              onStopTimer()
              setIsOpen(false)
            }}
          >
            <Pause size={11} weight="bold" />
            Pause
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => {
              onResumeTimer()
              setIsOpen(false)
            }}
          >
            <Play size={11} weight="bold" />
            Resume
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => onSubtractTimerSeconds(30)}
          >
            −30s
          </Button>
          <Button type="button" variant="secondary" size="xs" onClick={() => onAddTimerSeconds(30)}>
            +30s
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2xs">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              onResetTimer()
              setIsOpen(false)
            }}
            className="border border-border-subtle/70"
          >
            <ArrowCounterClockwise size={11} weight="bold" />
            Reset
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              setTrackedDurationSec(null)
              onClearTimer()
              setIsOpen(false)
            }}
            className="border border-border-subtle/70 text-text-muted hover:text-status-recording"
          >
            <X size={11} weight="bold" />
            Clear
          </Button>
        </div>
      </div>
    </Popover>
  )
}
