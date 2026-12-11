import React from 'react'
import type { KeyboardShortcuts, OutputProfile } from '../../../../shared/types'
import { mergeWithDefaults } from '../../../../shared/keyboardShortcuts'
import { Button } from '../ui'
import type { NdiStatusPhase } from '../../../../shared/ndi'

export interface WorkspaceFooterProps {
  outputs?: Record<'audience' | 'stage' | 'stream', OutputProfile>
  ndiPhase?: NdiStatusPhase | null
  shortcuts: KeyboardShortcuts | undefined
  isClear: boolean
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
  isClear,
  isLogoOnly,
  isBlackout,
  isFrozen = false,
  onOpenShortcuts,
  onToggleClear,
  onToggleLogo,
  onToggleBlackout,
  onToggleFreeze
}) => {
  const ndiOn = ndiPhase === 'live' || ndiPhase === 'degraded' || ndiPhase === 'starting'
  return (
    <footer className="h-7 border-t border-border-subtle bg-background-secondary/30 px-md flex items-center justify-between gap-md select-none shrink-0 min-w-0">
      {/* Left: Output status */}
      <div className="flex items-center gap-sm text-2xs font-semibold text-text-secondary shrink-0">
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
                {role.label}: {on ? 'On' : 'Off'}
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

      {/* Center: Key Reference Guide */}
      <Button
        type="button"
        size="xs"
        variant="ghost"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
        onClick={onOpenShortcuts}
        className="block h-auto px-xs text-2xs text-text-muted font-medium min-w-0 truncate text-center"
      >
        {(() => {
          const s = mergeWithDefaults(shortcuts)
          return `Undo: Ctrl+Z | Redo: Ctrl+Y | Go Live: ${s.goLive} | Freeze: ${s.freeze} | Blackout: ${s.blackout} | Logo: ${s.logo} | Clear: ${s.clear}`
        })()}
      </Button>

      {/* Right: Quick Output Mode Toggles (exclusive group) */}
      <div className="flex gap-xs shrink-0">
        {onToggleFreeze && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-pressed={isFrozen}
            onClick={() => onToggleFreeze()}
            className={`h-5 px-xs text-2xs font-bold rounded-pill border ${
              isFrozen
                ? 'bg-sky-700 text-white border-transparent hover:bg-sky-700 hover:text-white'
                : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
            }`}
          >
            {isFrozen ? 'Frozen' : 'Freeze'}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-pressed={isClear}
          onClick={() => onToggleClear()}
          className={`h-5 px-xs text-2xs font-bold rounded-pill border ${
            isClear
              ? 'bg-status-warning text-slate-950 border-transparent hover:bg-status-warning hover:text-slate-950'
              : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
          }`}
        >
          Clear
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-pressed={isLogoOnly}
          onClick={() => onToggleLogo()}
          className={`h-5 px-xs text-2xs font-bold rounded-pill border ${
            isLogoOnly
              ? 'bg-violet-700 text-white border-transparent hover:bg-violet-700 hover:text-white'
              : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
          }`}
        >
          Logo
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-pressed={isBlackout}
          onClick={() => onToggleBlackout()}
          className={`h-5 px-xs text-2xs font-bold rounded-pill border ${
            isBlackout
              ? 'bg-status-recording text-white border-transparent hover:bg-status-recording hover:text-white'
              : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
          }`}
        >
          Blackout
        </Button>
      </div>
    </footer>
  )
}
