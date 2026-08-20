import { create } from 'zustand'
import type { AudioChannelRole, AudioTopology } from '../../../shared/audioTopology'
import {
  invalidateAudioTopologyForRemap,
  updateChannelLabel,
  updateChannelRole
} from '../../../shared/audioTopology'

/** Inspection audition state — never written to Live routing / presentation / output. */
export interface ChannelAuditionState {
  soloChannelIds: string[]
  mutedChannelIds: string[]
}

interface AudioTopologyUiState {
  /** Session topology for the selected capture device (operator labels live here). */
  deviceTopology: AudioTopology | null
  deviceId: string | null
  audition: ChannelAuditionState
  inspecting: boolean
  setDeviceTopology: (deviceId: string | null, topology: AudioTopology | null) => void
  patchDeviceChannel: (channelId: string, patch: { name?: string; role?: AudioChannelRole }) => void
  invalidateDeviceTopology: () => void
  setInspecting: (inspecting: boolean) => void
  toggleSolo: (channelId: string) => void
  toggleMute: (channelId: string) => void
  clearAudition: () => void
}

const emptyAudition = (): ChannelAuditionState => ({
  soloChannelIds: [],
  mutedChannelIds: []
})

export const useAudioTopologyStore = create<AudioTopologyUiState>((set, get) => ({
  deviceTopology: null,
  deviceId: null,
  audition: emptyAudition(),
  inspecting: false,
  setDeviceTopology: (deviceId, topology) =>
    set({
      deviceId,
      deviceTopology: topology,
      audition: emptyAudition(),
      inspecting: Boolean(topology)
    }),
  patchDeviceChannel: (channelId, patch) => {
    const current = get().deviceTopology
    if (!current) return
    let next = current
    if (typeof patch.name === 'string') {
      next = updateChannelLabel(next, channelId, patch.name)
    }
    if (patch.role) {
      next = updateChannelRole(next, channelId, patch.role)
    }
    set({ deviceTopology: next })
  },
  invalidateDeviceTopology: () => {
    const current = get().deviceTopology
    if (!current) return
    set({
      deviceTopology: invalidateAudioTopologyForRemap(current),
      audition: emptyAudition()
    })
  },
  setInspecting: (inspecting) => set({ inspecting }),
  toggleSolo: (channelId) => {
    const { audition } = get()
    const has = audition.soloChannelIds.includes(channelId)
    set({
      audition: {
        ...audition,
        soloChannelIds: has
          ? audition.soloChannelIds.filter((id) => id !== channelId)
          : [...audition.soloChannelIds, channelId]
      }
    })
  },
  toggleMute: (channelId) => {
    const { audition } = get()
    const has = audition.mutedChannelIds.includes(channelId)
    set({
      audition: {
        ...audition,
        mutedChannelIds: has
          ? audition.mutedChannelIds.filter((id) => id !== channelId)
          : [...audition.mutedChannelIds, channelId]
      }
    })
  },
  clearAudition: () => set({ audition: emptyAudition(), inspecting: false })
}))
