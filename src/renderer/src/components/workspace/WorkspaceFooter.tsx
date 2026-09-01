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
  onToggleClear: () => void
  onToggleLogo: () => void
  onToggleBlackout: () => void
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
  onToggleClear,
  onToggleLogo,
  onToggleBlackout
}) => {
  const ndiOn = ndiPhase === 'live' || ndiPhase === 'degraded' || ndiPhase === 'starting'
  return (
    <footer className="h-10 border-t border-border-subtle bg-background-secondary/30 px-md flex items-center justify-between gap-md select-none shrink-0 min-w-0">
      {/* Left: Output status */}
      <div className="flex items-center gap-sm text-[10px] font-semibold text-text-secondary shrink-0">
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
      <div className="text-[10px] text-text-muted font-medium min-w-0 truncate text-center">
        {(() => {
          const s = mergeWithDefaults(shortcuts)
          return `Undo: Ctrl+Z | Redo: Ctrl+Y | Go Live: ${s.goLive} | Blackout: ${s.blackout} | Logo: ${s.logo} | Clear: ${s.clear}`
        })()}
      </div>

      {/* Right: Quick Output Mode Toggles (exclusive group) */}
      <div className="flex gap-xs shrink-0">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onToggleClear()}
          className={`px-sm py-[2px] text-[10px] font-bold rounded-pill h-auto border ${
            isClear
              ? 'bg-status-warning text-white border-transparent shadow-xs hover:bg-status-warning hover:text-white'
              : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
          }`}
        >
          Clear
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onToggleLogo()}
          className={`px-sm py-[2px] text-[10px] font-bold rounded-pill h-auto border ${
            isLogoOnly
              ? 'bg-action-accent text-white border-transparent shadow-xs hover:bg-action-accent hover:text-white'
              : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
          }`}
        >
          Logo
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onToggleBlackout()}
          className={`px-sm py-[2px] text-[10px] font-bold rounded-pill h-auto border ${
            isBlackout
              ? 'bg-status-recording text-white border-transparent shadow-xs hover:bg-status-recording hover:text-white'
              : 'border-border text-text-secondary hover:text-text-primary hover:bg-background-secondary'
          }`}
        >
          Blackout
        </Button>
      </div>
    </footer>
  )
}
