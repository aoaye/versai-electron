import { useRef, useLayoutEffect, useState } from 'react'
import { formatElapsedMs } from '../../../../shared/timeFormat'
import { Button } from '../ui'

interface ServiceTrimControlsProps {
  duration: number
  start: number
  end: number
  valid: boolean
  onMove: (edge: 'start' | 'end', seconds: number) => void
  onReset: () => void
  onCancel: () => void
  onApply: () => Promise<boolean>
}

function label(seconds: number): string {
  const ms = Math.round(seconds * 1000)
  return `${formatElapsedMs(ms, { padMinutes: true })}.${String(ms % 1000).padStart(3, '0')}`
}

export function ServiceTrimControls({
  duration,
  start,
  end,
  valid,
  onMove,
  onReset,
  onCancel,
  onApply
}: ServiceTrimControlsProps): React.JSX.Element {
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle')
  const startRef = useRef<HTMLInputElement>(null)
  const group = useRef<HTMLFieldSetElement>(null)
  useLayoutEffect(() => {
    startRef.current?.focus()
  }, [])
  const saving = status === 'saving'

  const apply = async (): Promise<void> => {
    group.current?.focus()
    setStatus('saving')
    try {
      if (await onApply()) return
    } catch {
      // Keep the draft available for retry on transport failures too.
    }
    setStatus('error')
  }

  return (
    <fieldset
      ref={group}
      tabIndex={-1}
      disabled={saving}
      className="min-w-0 text-[11px] text-text-secondary"
    >
      <legend>Trim preview · Recording time</legend>
      {(['start', 'end'] as const).map((edge) => {
        const value = edge === 'start' ? start : end
        const title = edge === 'start' ? 'Start' : 'End'
        return (
          <label key={edge} className="flex items-center gap-2">
            <span className="w-8">{title}</span>
            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native draggable trim handle */}
            <input
              ref={edge === 'start' ? startRef : undefined}
              type="range"
              aria-label={`Trim ${edge}`}
              aria-valuetext={label(value)}
              min={0}
              max={duration}
              step={0.001}
              value={value}
              title="Arrow keys adjust by a second, Shift by 10 seconds, Alt by a millisecond"
              onKeyDown={(event) => {
                if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
                event.preventDefault()
                const direction = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1
                setStatus('idle')
                onMove(
                  edge,
                  Math.max(
                    0,
                    Math.min(
                      duration,
                      value + direction * (event.altKey ? 0.001 : event.shiftKey ? 10 : 1)
                    )
                  )
                )
              }}
              onChange={(event) => {
                setStatus('idle')
                onMove(edge, event.currentTarget.valueAsNumber)
              }}
              className="h-5 min-w-0 flex-1 cursor-pointer accent-action-primary"
            />
            <span className="font-mono tabular-nums">{label(value)}</span>
          </label>
        )
      })}
      <div className="flex flex-wrap items-center justify-end gap-1">
        {!valid && <span role="alert">Choose an end after the start.</span>}
        {status === 'error' && <span role="alert">Could not save trim. Try again.</span>}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            setStatus('idle')
            onReset()
          }}
        >
          Reset
        </Button>
        <Button type="button" variant="ghost" size="xs" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          size="xs"
          disabled={saving || !valid}
          onClick={apply}
        >
          {saving ? 'Saving…' : 'Apply'}
        </Button>
      </div>
    </fieldset>
  )
}
