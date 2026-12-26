import { Keyboard, Snowflake, Eraser, ImageSquare, Moon } from '@phosphor-icons/react'
import { useLiveLabels } from '../../liveLabels'
import React from 'react'
import { getScriptureAutomationSuppression } from '../../../../shared/liveSuggestions/scriptureAutomationExecutor'
import { matchShortcut } from '../../../../shared/keyboardShortcuts'
import { useSettingsStore } from '../../stores/settingsStore'

function PauseScripture({ binding }: { binding: string }): React.JSX.Element {
  const pause = getScriptureAutomationSuppression()
  const [label, setLabel] = React.useState(() => pause.pauseLabel(Date.now()))
  const refresh = React.useCallback(() => setLabel(pause.pauseLabel(Date.now())), [pause])
  const start = React.useCallback(() => {
    pause.press(Date.now())
    refresh()
  }, [pause, refresh])
  const stop = React.useCallback(
    (cancel = false) => {
      pause.release(Date.now(), useSettingsStore.getState().scriptureSnoozeSeconds ?? 15, cancel)
      refresh()
    },
    [pause, refresh]
  )
  React.useEffect(() => {
    let code = ''
    const down = (e: KeyboardEvent): void => {
      if (
        e.repeat ||
        e.defaultPrevented ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,[contenteditable=true],[role=dialog]')) ||
        !matchShortcut(e, binding)
      )
        return
      e.preventDefault()
      code = e.code
      start()
    }
    const up = (e: KeyboardEvent): void => {
      if (code && code === e.code) {
        code = ''
        stop()
      }
    }
    const cancel = (): void => {
      code = ''
      stop(true)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [binding, start, stop])
  React.useEffect(() => {
    if (label === 'Pause Auto-Live') return
    const timer = setInterval(refresh, 200)
    return () => clearInterval(timer)
  }, [label, refresh])
  return (
    <Button
      variant="ghost"
      size="xs"
      title={
        'Hold to pause automatic scripture display or tap to snooze. Tap again to resume (' +
        binding +
        ')'
      }
      aria-pressed={label !== 'Pause Auto-Live'}
      onPointerDown={(e) => {
        if (e.button === 0) {
          e.currentTarget.setPointerCapture(e.pointerId)
          start()
        }
      }}
      onPointerUp={() => stop()}
      onPointerCancel={() => stop(true)}
      onClick={(e) => {
        if (!e.detail) {
          start()
          stop()
        }
      }}
    >
      {label}
    </Button>
  )
}
import type { KeyboardShortcuts, OutputProfile } from '../../../../shared/types'
import { mergeWithDefaults } from '../../../../shared/keyboardShortcuts'
import { Button } from '../ui'
import type { NdiStatusPhase } from '../../../../shared/ndi'

export interface WorkspaceFooterProps {
  outputs?: Record<'audience' | 'stage' | 'stream', OutputProfile>
  ndiPhase?: NdiStatusPhase | null
  shortcuts: KeyboardShortcuts | undefined
  isClear?: boolean
  canClear?: boolean
  isLogoOnly: boolean
  isBlackout: boolean
  isFrozen?: boolean
  onOpenShortcuts?: () => void
  onToggleClear: () => void
  onToggleLogo: () => void
  onToggleBlackout: () => void
  onToggleFreeze?: () => void
}

function ndiFooterLabel(phase: NdiStatusPhase | null | undefined): string {
  if (!phase || phase === 'disabled') return 'Off'
  if (phase === 'unavailable') return 'N/A'
  if (phase === 'live') return 'Live'
  if (phase === 'degraded') return 'Degraded'
  if (phase === 'starting' || phase === 'reconnecting') return 'Starting'
  if (phase === 'failed') return 'Failed'
  return 'Off'
}

export const WorkspaceFooter: React.FC<WorkspaceFooterProps> = ({
  outputs,
  ndiPhase,
  shortcuts,
  canClear = true,
  isLogoOnly,
  isBlackout,
  isFrozen = false,
  onOpenShortcuts,
  onToggleClear,
  onToggleLogo,
  onToggleBlackout,
  onToggleFreeze
}) => {
  const labels = useLiveLabels()
  const ndiOn = ndiPhase === 'live' || ndiPhase === 'degraded' || ndiPhase === 'starting'
  const keys = mergeWithDefaults(shortcuts)
  const controls = [
    {
      label: 'Freeze',
      icon: Snowflake,
      shortcut: keys.freeze,
      pressed: isFrozen,
      toggle: onToggleFreeze,
      active: 'bg-sky-700 text-white hover:bg-sky-700 hover:text-white'
    },
    {
      label: 'Clear',
      icon: Eraser,
      shortcut: keys.clear,
      pressed: false,
      oneShot: true,
      disabled: !canClear,
      toggle: onToggleClear,
      active: ''
    },
    {
      label: 'Logo',
      icon: ImageSquare,
      shortcut: keys.logo,
      pressed: isLogoOnly,
      toggle: onToggleLogo,
      active: 'bg-violet-700 text-white hover:bg-violet-700 hover:text-white'
    },
    {
      label: 'Blackout',
      icon: Moon,
      shortcut: keys.blackout,
      pressed: isBlackout,
      toggle: onToggleBlackout,
      active: 'bg-status-recording text-white hover:bg-status-recording hover:text-white'
    }
  ] as const
  return (
    <footer className="h-10 border-t border-border-subtle bg-background-elevated px-md flex items-center justify-between gap-md select-none shrink-0 min-w-0">
      {/* Left: Output status */}
      <div className="flex items-center gap-3 text-[11px] font-medium text-text-secondary shrink-0">
        {(
          [
            { id: 'audience' as const, label: 'Audience' },
            { id: 'stage' as const, label: 'Stage' },
            { id: 'stream' as const, label: 'Stream' }
          ] as const
        ).map((role) => {
          const on = !!outputs?.[role.id]?.enabled
          return (
            <div key={role.id} className="flex items-center gap-xs">
              <span
                className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-status-streaming' : 'bg-status-disconnected'}`}
              />
              <span>
                {labels[role.label]}: {on ? labels.On : labels.Off}
              </span>
            </div>
          )
        })}
        <div className="flex items-center gap-xs" data-testid="footer-ndi-status">
          <span
            className={`h-1.5 w-1.5 rounded-full ${ndiOn ? 'bg-status-streaming' : 'bg-status-disconnected'}`}
          />
          <span>NDI: {ndiFooterLabel(ndiPhase)}</span>
        </div>
      </div>

      <Button
        type="button"
        size="xs"
        variant="ghost"
        aria-label="Keyboard shortcuts"
        title={`Keyboard shortcuts · Go Live (${keys.goLive})`}
        onClick={onOpenShortcuts}
        className="ml-auto h-7 gap-1.5 px-2 text-[11px] text-text-secondary"
      >
        <Keyboard size={16} aria-hidden />
        <span className="hidden lg:inline">{labels.Shortcuts}</span>
      </Button>
      <PauseScripture binding={mergeWithDefaults(shortcuts).suppressScripture ?? ''} />
      <div
        role="group"
        aria-label="Live output controls"
        className="flex shrink-0 gap-1 border-l border-border-subtle pl-3"
      >
        {controls.map((control) => {
          const { label, icon: Icon, shortcut, pressed, toggle, active } = control
          const isOneShot = 'oneShot' in control && control.oneShot
          const isDisabled = 'disabled' in control && Boolean(control.disabled)
          return (
            toggle && (
              <Button
                key={label}
                type="button"
                variant="ghost"
                size="xs"
                disabled={isDisabled}
                {...(isOneShot ? {} : { 'aria-pressed': pressed })}
                title={`${labels[label]} (${shortcut})`}
                onClick={() => toggle()}
                className={`h-7 gap-1.5 rounded-md px-2.5 text-xs font-semibold ${pressed ? active : 'text-text-secondary hover:text-text-primary hover:bg-background-secondary'}`}
              >
                <Icon aria-hidden size={14} weight={pressed ? 'fill' : 'regular'} />
                {label === 'Freeze' && pressed ? labels.Frozen : labels[label]}
              </Button>
            )
          )
        })}
      </div>
    </footer>
  )
}
