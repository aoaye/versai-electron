/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { ChannelTopologyInspector } from '../../../src/renderer/src/components/audio/ChannelTopologyInspector'
import { createAudioTopology } from '../../../src/shared/audioTopology'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'

describe('ChannelTopologyInspector audition isolation', () => {
  it('solo/mute do not mutate presentation or output stores', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 'inspect'
    })

    const presentationBefore = usePresentationStore.getState()
    const outputBefore = useOutputStore.getState()

    const onToggleSolo = jest.fn()
    const onToggleMute = jest.fn()

    render(
      <ChannelTopologyInspector
        topology={topology}
        inspecting
        audition={{
          soloChannelIds: [],
          mutedChannelIds: [],
          onToggleSolo,
          onToggleMute
        }}
        onRename={jest.fn()}
        onSetRole={jest.fn()}
      />
    )

    expect(screen.queryByTestId('channel-topology-inspecting-badge')).toBeNull()
    expect(screen.queryByTestId('channel-topology-close')).toBeNull()
    fireEvent.click(screen.getByTestId('channel-solo-0'))
    fireEvent.click(screen.getByTestId('channel-mute-1'))
    expect(onToggleSolo).toHaveBeenCalledWith(topology.channels[0].id)
    expect(onToggleMute).toHaveBeenCalledWith(topology.channels[1].id)

    expect(usePresentationStore.getState()).toBe(presentationBefore)
    expect(useOutputStore.getState()).toBe(outputBefore)
  })

  it('renders close button when onClose is provided and invokes it on click (UI-19)', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 'inspect'
    })
    const onClose = jest.fn()

    render(
      <ChannelTopologyInspector
        topology={topology}
        audition={{
          soloChannelIds: [],
          mutedChannelIds: [],
          onToggleSolo: jest.fn(),
          onToggleMute: jest.fn()
        }}
        onRename={jest.fn()}
        onSetRole={jest.fn()}
        onClose={onClose}
      />
    )

    fireEvent.click(screen.getByTestId('channel-topology-close'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
