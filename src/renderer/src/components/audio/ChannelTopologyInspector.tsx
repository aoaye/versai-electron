import React, { useMemo } from 'react'
import { X } from '@phosphor-icons/react'
import {
  AUDIO_CHANNEL_ROLE_VALUES,
  type AudioChannelRole,
  type AudioTopology
} from '../../../../shared/audioTopology'
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../ui'

export interface ChannelAuditionControls {
  soloChannelIds: string[]
  mutedChannelIds: string[]
  onToggleSolo: (channelId: string) => void
  onToggleMute: (channelId: string) => void
}

export interface ChannelTopologyInspectorProps {
  topology: AudioTopology
  /** Optional inspection state marker (audition only — not Live routing). */
  inspecting?: boolean
  audition: ChannelAuditionControls
  onRename: (channelId: string, name: string) => void
  onSetRole: (channelId: string, role: AudioChannelRole) => void
  onClose?: () => void
  className?: string
}

const ROLE_LABELS: Record<string, string> = {
  MAIN_L: 'Main L',
  MAIN_R: 'Main R',
  CLICK: 'Click',
  CUE: 'Cue',
  GUIDE: 'Guide',
  STEM: 'Stem',
  LTC: 'LTC',
  UNKNOWN: 'Unknown'
}

function roleLabel(role: string): string {
  if (ROLE_LABELS[role]) return ROLE_LABELS[role]
  if (role.startsWith('CHANNEL_')) return `Channel ${role.slice('CHANNEL_'.length)}`
  return role
}

/**
 * Compact channel list for inspection.
 * Solo/mute flags are inspection markers only (no listen graph here; Live routing untouched).
 */
export const ChannelTopologyInspector: React.FC<ChannelTopologyInspectorProps> = ({
  topology,
  inspecting = false,
  audition,
  onRename,
  onSetRole,
  onClose,
  className
}) => {
  const roleOptions = useMemo(() => {
    const numbered = topology.channels.map((_, i) => `CHANNEL_${i + 1}` as AudioChannelRole)
    const set = new Set<string>([...AUDIO_CHANNEL_ROLE_VALUES, ...numbered])
    for (const ch of topology.channels) set.add(ch.role)
    return Array.from(set)
  }, [topology.channels])

  return (
    <div
      className={`rounded border border-border-subtle bg-background-secondary/30 p-xs ${className ?? ''}`}
      data-testid="channel-topology-inspector"
      data-inspecting={inspecting ? 'true' : 'false'}
    >
      <div className="flex items-start justify-between gap-xs mb-2xs">
        <div>
          <p className="text-[11px] font-semibold text-text-secondary">
            Channel topology ({topology.channelCount})
          </p>
          <p className="text-[10px] text-text-muted">
            {topology.layoutKnown && topology.layout
              ? `Layout: ${topology.layout}`
              : 'Layout: unknown / numbered'}
            {topology.sampleRate ? ` · ${topology.sampleRate} Hz` : ''}
            {topology.sampleFormat ? ` · ${topology.sampleFormat}` : ''}
          </p>
        </div>
        {onClose ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onClose}
            aria-label="Close channel topology"
            title="Close channel topology"
            data-testid="channel-topology-close"
            className="h-5 w-5 p-0 text-text-muted hover:text-text-primary shrink-0"
          >
            <X size={12} weight="bold" />
          </Button>
        ) : null}
      </div>

      {topology.warning || !topology.layoutKnown ? (
        <p
          className="mb-2xs text-[10px] text-status-warning"
          role="status"
          data-testid="channel-topology-warning"
        >
          {topology.warning ??
            'Unknown or nonstandard layout — assign roles before committing Live routing.'}
        </p>
      ) : null}

      {topology.remapNeeded ? (
        <p
          className="mb-2xs text-[10px] text-status-danger"
          role="alert"
          data-testid="channel-topology-remap"
        >
          Remap required — source fingerprint or device capabilities changed.
        </p>
      ) : null}

      <ul className="flex flex-col gap-1 max-h-48 overflow-y-auto">
        {topology.channels.map((channel) => {
          const solo = audition.soloChannelIds.includes(channel.id)
          const muted = audition.mutedChannelIds.includes(channel.id)
          return (
            <li
              key={channel.id}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1 items-center rounded bg-background/60 px-1.5 py-1"
              data-testid={`channel-row-${channel.index}`}
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <Label className="sr-only" htmlFor={`ch-name-${channel.id}`}>
                  Channel {channel.index + 1} name
                </Label>
                <Input
                  id={`ch-name-${channel.id}`}
                  defaultValue={channel.name}
                  key={`${channel.id}:${channel.name}`}
                  onBlur={(e) => {
                    const next = e.target.value.trim()
                    if (next && next !== channel.name) onRename(channel.id, next)
                  }}
                  className="h-7 text-[11px]"
                  aria-label={`Rename channel ${channel.index + 1}`}
                />
                <Select
                  value={channel.role}
                  onValueChange={(value) => onSetRole(channel.id, value as AudioChannelRole)}
                >
                  <SelectTrigger
                    className="h-7 text-[10px]"
                    aria-label={`Role for channel ${channel.index + 1}`}
                  >
                    <SelectValue placeholder="Role" />
                  </SelectTrigger>
                  <SelectContent>
                    {roleOptions.map((role) => (
                      <SelectItem key={role} value={role}>
                        {roleLabel(role)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={solo}
                aria-label={`Flag solo channel ${channel.index + 1} (inspection only)`}
                onClick={() => audition.onToggleSolo(channel.id)}
                className={`h-7 min-h-0 px-2 text-[10px] ${
                  solo ? 'bg-action-primary/20 text-action-primary' : 'text-text-muted'
                }`}
                data-testid={`channel-solo-${channel.index}`}
              >
                Flag solo
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={muted}
                aria-label={`Flag mute channel ${channel.index + 1} (inspection only)`}
                onClick={() => audition.onToggleMute(channel.id)}
                className={`h-7 min-h-0 px-2 text-[10px] ${
                  muted ? 'bg-status-danger/20 text-status-danger' : 'text-text-muted'
                }`}
                data-testid={`channel-mute-${channel.index}`}
              >
                Flag mute
              </Button>
            </li>
          )
        })}
      </ul>

      <p className="mt-1 text-[9px] text-text-muted">
        Flag solo/mute mark channels for inspection only — they do not change Live output or play
        audio here (listen/routing matrix is VRS-181).
      </p>
    </div>
  )
}
