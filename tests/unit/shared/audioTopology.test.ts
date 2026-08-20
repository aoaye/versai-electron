import {
  audioTopologyFingerprint,
  createAudioTopology,
  invalidateAudioTopologyForRemap,
  isTopologyStale,
  mergeOperatorChannelEdits,
  parseAudioTopologyJson,
  serializeAudioTopology,
  updateChannelLabel,
  updateChannelRole
} from '../../../src/shared/audioTopology'

describe('audioTopology helpers', () => {
  it('builds mono/stereo/multichannel defaults without inventing stereo for mono', () => {
    const mono = createAudioTopology({
      channelCount: 1,
      provenance: 'FILE',
      idPrefix: 't',
      layout: 'mono',
      sampleRate: 48_000
    })
    expect(mono.channelCount).toBe(1)
    expect(mono.channels[0].role).toBe('MAIN_L')
    expect(mono.layoutKnown).toBe(true)

    const stereo = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 't',
      layout: 'stereo'
    })
    expect(stereo.channels.map((c) => c.role)).toEqual(['MAIN_L', 'MAIN_R'])

    const multi = createAudioTopology({
      channelCount: 8,
      provenance: 'FILE',
      idPrefix: 't',
      layout: null
    })
    expect(multi.layoutKnown).toBe(false)
    expect(multi.warning).toMatch(/numbered/i)
    expect(multi.channels[3].role).toBe('CHANNEL_4')
  })

  it('round-trips Zod persistence and fingerprint helpers', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'CAPTURE_DEVICE',
      idPrefix: 'dev',
      sampleRate: 48_000,
      sampleFormat: 'f32'
    })
    const json = serializeAudioTopology(topology)
    const parsed = parseAudioTopologyJson(json)
    expect(parsed).toEqual(topology)
    expect(audioTopologyFingerprint(topology)).toContain('MAIN_L')
  })

  it('invalidates labels on remap and detects stale content fingerprints', () => {
    const topology = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 'f'
    })
    const labeled = updateChannelRole(
      updateChannelLabel(topology, topology.channels[0].id, 'Click'),
      topology.channels[0].id,
      'CLICK'
    )
    const remapped = invalidateAudioTopologyForRemap(labeled)
    expect(remapped.remapNeeded).toBe(true)
    expect(remapped.channels[0].role).toBe('MAIN_L')
    expect(remapped.channels[0].name).toBe('Main L')

    expect(isTopologyStale('abc', 'abc')).toBe(false)
    expect(isTopologyStale('abc', 'def')).toBe(true)
    expect(isTopologyStale(null, 'def')).toBe(true)
    expect(isTopologyStale('abc', null)).toBe(false)
  })

  it('merges operator edits when channel count matches', () => {
    const probed = createAudioTopology({
      channelCount: 2,
      provenance: 'FILE',
      idPrefix: 'new',
      sampleRate: 44_100
    })
    const previous = updateChannelRole(
      createAudioTopology({ channelCount: 2, provenance: 'FILE', idPrefix: 'old' }),
      'old:ch0',
      'CLICK'
    )
    const merged = mergeOperatorChannelEdits(probed, previous)
    expect(merged.sampleRate).toBe(44_100)
    expect(merged.channels[0].role).toBe('CLICK')
  })
})
