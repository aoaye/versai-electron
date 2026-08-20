import {
  audioTopologyFromFfprobeJson,
  mediaMetadataFromFfprobeStdout
} from '../../../src/media/ffmpegService'

describe('ffmpegService audio topology probe parsing', () => {
  it('retains exact mono channel count and sample metadata', () => {
    const stdout = JSON.stringify({
      streams: [
        {
          index: 0,
          codec_type: 'audio',
          codec_name: 'pcm_s16le',
          channels: 1,
          channel_layout: 'mono',
          sample_rate: '48000',
          sample_fmt: 's16',
          duration: '12.5'
        }
      ],
      format: { duration: '12.5' }
    })
    const meta = mediaMetadataFromFfprobeStdout(stdout, '/tmp/click.wav', 'fp-mono')
    expect(meta.audioProbeError).toBeNull()
    expect(meta.audioTopology?.channelCount).toBe(1)
    expect(meta.audioTopology?.layout).toBe('mono')
    expect(meta.audioTopology?.sampleRate).toBe(48_000)
    expect(meta.audioTopology?.sampleFormat).toBe('s16')
    expect(meta.audioTopology?.durationSeconds).toBe(12.5)
    expect(meta.contentFingerprint).toBe('fp-mono')
  })

  it('retains stereo order without inventing channels', () => {
    const { topology, error } = audioTopologyFromFfprobeJson(
      {
        streams: [
          {
            codec_type: 'audio',
            channels: 2,
            channel_layout: 'stereo',
            sample_rate: '44100',
            sample_fmt: 'fltp'
          }
        ],
        format: { duration: '3' }
      },
      'file:track'
    )
    expect(error).toBeNull()
    expect(topology?.channelCount).toBe(2)
    expect(topology?.channels.map((c) => c.index)).toEqual([0, 1])
    expect(topology?.channels.map((c) => c.role)).toEqual(['MAIN_L', 'MAIN_R'])
  })

  it('uses the primary audio stream only and warns when more streams exist', () => {
    const { topology, error } = audioTopologyFromFfprobeJson(
      {
        streams: [
          { codec_type: 'video', width: 1920, height: 1080 },
          {
            codec_type: 'audio',
            index: 1,
            channels: 6,
            channel_layout: '5.1',
            sample_rate: '48000',
            sample_fmt: 'fltp'
          },
          {
            codec_type: 'audio',
            index: 2,
            channels: 2,
            channel_layout: 'stereo',
            sample_rate: '48000'
          }
        ],
        format: { duration: '60' }
      },
      'file:show'
    )
    expect(error).toBeNull()
    expect(topology?.channelCount).toBe(6)
    expect(topology?.layoutKnown).toBe(false)
    expect(topology?.warning).toMatch(/2 audio streams/i)
  })

  it('refuses to invent stereo when channel count is missing', () => {
    const { topology, error } = audioTopologyFromFfprobeJson(
      {
        streams: [{ codec_type: 'audio', codec_name: 'aac', sample_rate: '48000' }],
        format: { duration: '1' }
      },
      'file:bad'
    )
    expect(topology).toBeNull()
    expect(error).toMatch(/refusing to invent stereo/i)
  })

  it('warns for unknown layouts while keeping numbered channels usable', () => {
    const { topology } = audioTopologyFromFfprobeJson(
      {
        streams: [
          {
            codec_type: 'audio',
            channels: 4,
            channel_layout: 'custom-quad-x',
            sample_rate: '96000',
            sample_fmt: 's32'
          }
        ]
      },
      'file:custom'
    )
    expect(topology?.channelCount).toBe(4)
    expect(topology?.layoutKnown).toBe(false)
    expect(topology?.warning).toMatch(/numbered|nonstandard|unknown/i)
    expect(topology?.channels[2].name).toBe('Channel 3')
  })

  it('parses video dimensions from non-v:0-only probe output', () => {
    const meta = mediaMetadataFromFfprobeStdout(
      JSON.stringify({
        streams: [
          {
            codec_type: 'audio',
            channels: 2,
            channel_layout: 'stereo',
            sample_rate: '48000'
          },
          { codec_type: 'video', width: 1280, height: 720 }
        ],
        format: { duration: '9' }
      }),
      '/media/clip.mov'
    )
    expect(meta.width).toBe(1280)
    expect(meta.height).toBe(720)
    expect(meta.duration).toBe(9)
    expect(meta.audioTopology?.channelCount).toBe(2)
  })
})
