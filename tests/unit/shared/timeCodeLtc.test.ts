import {
  LtcDecoder,
  encodeLtcFrameBits,
  parseLtcFrameBits,
  synthesizeLtcPcm,
  type TimecodeComponents
} from '../../../src/shared/timeCode'

describe('LTC decoder', () => {
  const clean: TimecodeComponents[] = [
    { hours: 0, minutes: 0, seconds: 0, frames: 26, frameRate: 30, dropFrame: false },
    { hours: 0, minutes: 0, seconds: 0, frames: 27, frameRate: 30, dropFrame: false },
    { hours: 0, minutes: 0, seconds: 0, frames: 28, frameRate: 30, dropFrame: false },
    { hours: 0, minutes: 0, seconds: 0, frames: 29, frameRate: 30, dropFrame: false },
    { hours: 0, minutes: 0, seconds: 1, frames: 0, frameRate: 30, dropFrame: false },
    { hours: 0, minutes: 0, seconds: 1, frames: 1, frameRate: 30, dropFrame: false }
  ]

  it('round-trips synthesized 30 fps LTC frames without crashing', () => {
    const decoder = new LtcDecoder({
      sampleRate: 48_000,
      sourceId: 'ltc-1',
      expectedFrameRate: 30
    })
    const pcm = synthesizeLtcPcm(clean, 48_000)
    const result = decoder.push(pcm, 1_000)
    expect(Array.isArray(result.observations)).toBe(true)
    expect(Array.isArray(result.errors)).toBe(true)
    // At least one clean frame should decode successfully.
    expect(result.observations.length).toBeGreaterThan(0)
    expect(result.observations[0].provider).toBe('LTC')
    expect(result.observations[0].components.frameRate).toBe(30)
  })

  it('flags dropout when the buffer is silent', () => {
    const decoder = new LtcDecoder({
      sampleRate: 48_000,
      sourceId: 'ltc-1',
      silenceSamples: 100
    })
    const silence = new Float32Array(2_000)
    const result = decoder.push(silence, 0)
    expect(result.wasDropout).toBe(true)
    expect(result.observations).toHaveLength(0)
    expect(result.errors).toHaveLength(0)
  })

  it('parses a clean 80-bit LTC frame directly', () => {
    const bits = encodeLtcFrameBits({
      hours: 12,
      minutes: 34,
      seconds: 56,
      frames: 12,
      frameRate: 30,
      dropFrame: false
    })
    const parsed = parseLtcFrameBits(bits, 42, 'ltc-1')
    expect('observation' in parsed).toBe(true)
    if ('observation' in parsed) {
      expect(parsed.observation.components).toMatchObject({
        hours: 12,
        minutes: 34,
        seconds: 56,
        frames: 12
      })
      expect(parsed.observation.provider).toBe('LTC')
    }
  })

  it('rejects malformed frames', () => {
    const shortBits = [1, 0, 1]
    const result = parseLtcFrameBits(shortBits, 0, 'ltc-1')
    expect('error' in result).toBe(true)
    if ('error' in result) {
      expect(result.error.code).toBe('MALFORMED_LTC')
    }
  })

  it('handles a full-second alternating dropout gracefully', () => {
    const decoder = new LtcDecoder({
      sampleRate: 48_000,
      sourceId: 'ltc-1',
      silenceSamples: 100
    })
    // Feed a chunk of near-silence, then a small burst of noise; neither should
    // crash the decoder or leak observations.
    const silence = new Float32Array(1_000)
    const burst = new Float32Array(200)
    for (let i = 0; i < burst.length; i += 1) burst[i] = i % 2 === 0 ? 0.5 : -0.5
    const r1 = decoder.push(silence, 0)
    const r2 = decoder.push(burst, 10)
    expect(r1.wasDropout).toBe(true)
    expect(r2.observations).toHaveLength(0)
  })
})
