const mockExecFile = jest.fn()
const mockAccess = jest.fn()
const mockStat = jest.fn()

jest.mock('child_process', () => ({
  execFile: (...args: unknown[]) => mockExecFile(...args)
}))

jest.mock('fs/promises', () => ({
  access: (...args: unknown[]) => mockAccess(...args),
  stat: (...args: unknown[]) => mockStat(...args)
}))

import {
  audioTopologyFromFfprobeJson,
  generateThumbnail,
  isFfmpegAvailable,
  mediaMetadataFromFfprobeStdout,
  resetFfmpegAvailabilityForTests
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

function setupExecFileResult(
  handler: (cmd: string, args: string[]) => { err?: NodeJS.ErrnoException; stdout?: string }
): void {
  mockExecFile.mockImplementation((cmd: string, args: string[], ...rest: unknown[]) => {
    const cb = rest[rest.length - 1] as (
      err: Error | null,
      res?: { stdout: string; stderr: string }
    ) => void
    const outcome = handler(cmd, args)
    if (outcome.err) {
      cb(outcome.err)
    } else {
      cb(null, { stdout: outcome.stdout ?? '', stderr: '' })
    }
  })
}

describe('ffmpegService ENOENT missing-binary guard (CLN-17)', () => {
  let warnSpy: jest.SpyInstance

  beforeEach(() => {
    resetFfmpegAvailabilityForTests()
    mockExecFile.mockReset()
    mockAccess.mockReset()
    mockStat.mockReset()
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warnSpy.mockRestore()
  })

  it('fails fast on ENOENT without 0s retry, warns once, and caches unavailability', async () => {
    const enoent = Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' })
    mockAccess.mockRejectedValue(enoent)
    setupExecFileResult(() => ({ err: enoent }))

    const first = await generateThumbnail('/media/video.mp4', '/thumbs/v1.png', 2)
    expect(first).toBeNull()
    expect(isFfmpegAvailable()).toBe(false)
    // Only the PATH probe ('ffmpeg', ['-version']) ran; no thumbnail spawn and no 0s retry.
    expect(mockExecFile).toHaveBeenCalledTimes(1)
    expect(mockExecFile.mock.calls[0]?.slice(0, 2)).toEqual(['ffmpeg', ['-version']])
    expect(warnSpy).toHaveBeenCalledTimes(1)

    // Subsequent calls short-circuit immediately without spawning or warning again.
    const second = await generateThumbnail('/media/video2.mp4', '/thumbs/v2.png', 2)
    expect(second).toBeNull()
    expect(mockExecFile).toHaveBeenCalledTimes(1)
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('caches unavailability and skips 0s retry when thumbnail spawn itself throws ENOENT', async () => {
    const enoent = Object.assign(new Error('spawn ffmpeg.exe ENOENT'), { code: 'ENOENT' })
    mockAccess.mockResolvedValue(undefined)
    setupExecFileResult(() => ({ err: enoent }))

    const res = await generateThumbnail('/media/video.mp4', '/thumbs/v1.png', 2)
    expect(res).toBeNull()
    expect(isFfmpegAvailable()).toBe(false)
    // Called once at 2s; skipped 0s retry immediately on ENOENT.
    expect(mockExecFile).toHaveBeenCalledTimes(1)
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('falls back to system ffmpeg on PATH when static binary is missing', async () => {
    mockAccess.mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }))
    mockStat.mockResolvedValue({ size: 1024 })
    setupExecFileResult(() => ({}))

    const res = await generateThumbnail('/media/video.mp4', '/thumbs/v1.png', 2)
    expect(res).toBe('/thumbs/v1.png')
    expect(isFfmpegAvailable()).toBe(true)
    expect(mockExecFile).toHaveBeenNthCalledWith(
      1,
      'ffmpeg',
      ['-version'],
      expect.any(Object),
      expect.any(Function)
    )
    expect(mockExecFile).toHaveBeenNthCalledWith(
      2,
      'ffmpeg',
      expect.arrayContaining(['-ss', '2', '/thumbs/v1.png']),
      expect.any(Function)
    )
  })

  it('preserves 0s fallback retry on non-ENOENT thumbnail errors when ffmpeg is present', async () => {
    mockAccess.mockResolvedValue(undefined)
    mockStat.mockResolvedValue({ size: 512 })
    let calls = 0
    setupExecFileResult(() => {
      calls += 1
      if (calls === 1) return { err: new Error('Invalid data found when processing input') }
      return {}
    })

    const res = await generateThumbnail('/media/short.mp4', '/thumbs/short.png', 2)
    expect(res).toBe('/thumbs/short.png')
    expect(isFfmpegAvailable()).toBe(true)
    expect(mockExecFile).toHaveBeenCalledTimes(2)
    expect(mockExecFile.mock.calls[0]?.[1]).toContain('2')
    expect(mockExecFile.mock.calls[1]?.[1]).toContain('0')
  })
})
