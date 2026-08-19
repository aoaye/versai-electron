import React from 'react'

export interface LevelMeterProps {
  value: number
  enabled?: boolean
  capturing?: boolean
  /** True when enable is on but start failed (permission denied, missing device, etc.). */
  failed?: boolean
}

export const LevelMeter: React.FC<LevelMeterProps> = ({
  value,
  enabled = true,
  capturing = true,
  failed = false
}) => {
  const idle = !enabled || !capturing
  const clamped = idle ? 0 : Math.max(0, Math.min(1, value))
  const percent = Math.round(clamped * 100)
  const statusText = !enabled
    ? 'Meter idle — capture is off.'
    : failed && !capturing
      ? 'Microphone is not capturing. See the error below.'
      : !capturing
        ? 'Waiting for the microphone…'
        : 'Speak to confirm the selected input.'
  const valueText = !enabled
    ? 'Capture off'
    : failed && !capturing
      ? 'Failed'
      : !capturing
        ? 'Waiting'
        : `${percent} percent`

  return (
    <div className="flex flex-col gap-2xs" data-testid="audio-level-meter">
      <div
        role="meter"
        aria-label="Input level"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={valueText}
        className="h-2 w-full max-w-sm rounded-pill bg-background-secondary border border-border-subtle overflow-hidden"
      >
        <div
          className={`h-full rounded-pill transition-[width] duration-fast ${
            percent > 85 ? 'bg-status-warning' : 'bg-action-primary'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-[10px] text-text-muted">{statusText}</span>
    </div>
  )
}
