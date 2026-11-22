import React, { useState } from 'react'
import type { AudioTopology } from '../../../../shared/audioTopology'
import { ChannelTopologyInspector } from '../audio/ChannelTopologyInspector'

interface MediaTopologyAuditionPanelProps {
  mediaId: string
  topology: AudioTopology
  onRename: (channelId: string, name: string) => void
  onSetRole: (channelId: string, role: string) => void
  onClose?: () => void
}

/** Remount via `key={mediaId}` from parent so audition resets without an effect. */
export const MediaTopologyAuditionPanel: React.FC<MediaTopologyAuditionPanelProps> = ({
  topology,
  onRename,
  onSetRole,
  onClose
}) => {
  const [soloChannelIds, setSoloChannelIds] = useState<string[]>([])
  const [mutedChannelIds, setMutedChannelIds] = useState<string[]>([])

  return (
    <ChannelTopologyInspector
      topology={topology}
      inspecting
      audition={{
        soloChannelIds,
        mutedChannelIds,
        onToggleSolo: (channelId) => {
          setSoloChannelIds((prev) =>
            prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
          )
        },
        onToggleMute: (channelId) => {
          setMutedChannelIds((prev) =>
            prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
          )
        }
      }}
      onRename={onRename}
      onSetRole={(channelId, role) => onSetRole(channelId, role)}
      onClose={onClose}
    />
  )
}
