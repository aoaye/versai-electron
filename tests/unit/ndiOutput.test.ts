import {
  NDI_AUDIO_SAMPLE_RATE,
  NewestPreferringFrameQueue,
  defaultNdiOutputSettings,
  isNdiPlatformSupported,
  isNdiStartAllowed,
  normalizeNdiOutputSettings,
  resolveHonestNdiPhase,
  resamplePcm16kMonoToNdi48kStereo,
  NDI_INTEGRATION_CAPABILITY
} from '../../src/shared/ndi'

describe('ndi capability', () => {
  it('exports stable integration.ndi key', () => {
    expect(NDI_INTEGRATION_CAPABILITY).toBe('integration.ndi')
  })

  it('soft-gates start when capability is false', () => {
    expect(isNdiStartAllowed(true)).toBe(true)
    expect(isNdiStartAllowed(false)).toBe(false)
  })
})

describe('ndi normalize', () => {
  it('reports the silent clock even if a legacy profile requests program audio', () => {
    expect(normalizeNdiOutputSettings({ audioSource: 'program' }).audioSource).toBe('silence')
  })

  it('returns defaults for empty input', () => {
    const s = normalizeNdiOutputSettings(undefined)
    expect(s.enabled).toBe(false)
    expect(s.width).toBe(1920)
    expect(s.height).toBe(1080)
    expect(s.fps).toBe(30)
    expect(s.sourceName).toBe('VersAI Stream')
    expect(s.colorRange).toBe('full')
  })

  it('coerces limited colour range to full for HB SDR', () => {
    expect(normalizeNdiOutputSettings({ colorRange: 'limited' }).colorRange).toBe('full')
  })

  it('clamps and maps fps buckets', () => {
    expect(normalizeNdiOutputSettings({ fps: 60 }).fps).toBe(60)
    expect(normalizeNdiOutputSettings({ fps: 55 }).fps).toBe(60)
    expect(normalizeNdiOutputSettings({ fps: 29 }).fps).toBe(30)
    expect(normalizeNdiOutputSettings({ width: 10 }).width).toBe(320)
  })

  it('keeps empty source name readable via default', () => {
    expect(normalizeNdiOutputSettings({ sourceName: '   ' }).sourceName).toBe('VersAI Stream')
  })

  it('defaultNdiOutputSettings merges overrides', () => {
    expect(defaultNdiOutputSettings({ enabled: true, fps: 60 }).enabled).toBe(true)
    expect(defaultNdiOutputSettings({ enabled: true, fps: 60 }).fps).toBe(60)
  })
})

describe('ndi platform', () => {
  it('supports only linux x64 for production enablement', () => {
    expect(isNdiPlatformSupported('linux', 'x64')).toBe(true)
    expect(isNdiPlatformSupported('linux', 'arm64')).toBe(false)
    expect(isNdiPlatformSupported('darwin', 'x64')).toBe(false)
    expect(isNdiPlatformSupported('win32', 'x64')).toBe(false)
  })
})

describe('ndi honest phase', () => {
  it('never claims live without accepted frames', () => {
    expect(
      resolveHonestNdiPhase({
        desired: 'live',
        diagnostics: { framesAccepted: 0, runtimePresent: true, platformSupported: true }
      })
    ).toBe('starting')
  })

  it('reports unavailable when runtime or platform missing', () => {
    expect(
      resolveHonestNdiPhase({
        desired: 'live',
        diagnostics: { framesAccepted: 10, runtimePresent: false, platformSupported: true }
      })
    ).toBe('unavailable')
  })

  it('allows live after frames accepted', () => {
    expect(
      resolveHonestNdiPhase({
        desired: 'live',
        diagnostics: { framesAccepted: 1, runtimePresent: true, platformSupported: true }
      })
    ).toBe('live')
  })
})

describe('NewestPreferringFrameQueue', () => {
  it('drops oldest when over capacity and takeNewest keeps only latest', () => {
    const q = new NewestPreferringFrameQueue<number>(2)
    q.push(1)
    q.push(2)
    q.push(3)
    expect(q.droppedFrames).toBe(1)
    expect(q.takeNewest()).toBe(3)
    expect(q.size).toBe(0)
    expect(q.droppedFrames).toBe(2)
  })

  it('bounds memory under sustained producer pressure', () => {
    const q = new NewestPreferringFrameQueue<Buffer>(2)
    for (let i = 0; i < 1000; i++) {
      q.push(Buffer.alloc(16, i % 255))
    }
    expect(q.size).toBeLessThanOrEqual(2)
    expect(q.droppedFrames).toBe(998)
  })
})

describe('ndi audio resample', () => {
  it('upsamples 16 kHz mono to 48 kHz stereo float', () => {
    expect(NDI_AUDIO_SAMPLE_RATE).toBe(48_000)
    const pcm = new Int16Array([0, 16384, -16384])
    const stereo = resamplePcm16kMonoToNdi48kStereo(pcm)
    expect(stereo.length).toBe(3 * 3 * 2)
  })
})
