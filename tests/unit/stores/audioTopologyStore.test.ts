/**
 * @jest-environment jsdom
 */
import { act } from 'react'
import { useAudioTopologyStore } from '../../../src/renderer/src/stores/audioTopologyStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { createAudioTopology } from '../../../src/shared/audioTopology'

describe('audioTopologyStore Live isolation', () => {
  beforeEach(() => {
    act(() => {
      useAudioTopologyStore.getState().clearAudition()
      useAudioTopologyStore.setState({ deviceTopology: null })
    })
  })

  it('invalidateDeviceTopology clears session topology without touching Live stores', () => {
    const presentationBefore = usePresentationStore.getState()
    const outputBefore = useOutputStore.getState()
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'dev'
    })

    act(() => {
      useAudioTopologyStore.getState().setDeviceTopology(topology)
      useAudioTopologyStore.getState().toggleSolo(topology.channels[0].id)
      useAudioTopologyStore.getState().invalidateDeviceTopology()
    })

    expect(useAudioTopologyStore.getState().deviceTopology).toBeNull()
    expect(useAudioTopologyStore.getState().audition.soloChannelIds).toEqual([])
    expect(usePresentationStore.getState()).toBe(presentationBefore)
    expect(useOutputStore.getState()).toBe(outputBefore)
  })
})
