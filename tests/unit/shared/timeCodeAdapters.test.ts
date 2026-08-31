import { ltcFrameAdapter, mtcFrameAdapter } from '../../../src/shared/serviceClockAdapters'
import { clockMappingSegmentInputSchema } from '../../../src/shared/serviceClockMapping'

describe('time-code mapping adapters', () => {
  const base = {
    serviceRunId: 'run-1',
    sourceId: 'ltc-1',
    frameAnchor: 900,
    frameRate: 30,
    serviceUsAnchor: 1_500_000
  }

  it('produces an LTC_FRAME segment with the frames unit', () => {
    const input = ltcFrameAdapter(base)
    expect(input.sourceKind).toBe('LTC_FRAME')
    expect(input.sourceUnit).toBe('frames')
    expect(input.frameRate).toBe(30)
    expect(input.dropFrame).toBe(false)
    // Passes the runtime schema validation.
    const parsed = clockMappingSegmentInputSchema.parse(input)
    expect(parsed.sourceKind).toBe('LTC_FRAME')
  })

  it('produces an MTC_FRAME segment with drop-frame flag when supplied', () => {
    const input = mtcFrameAdapter({ ...base, dropFrame: true, frameRate: 29.97 })
    expect(input.sourceKind).toBe('MTC_FRAME')
    expect(input.sourceUnit).toBe('frames')
    expect(input.dropFrame).toBe(true)
    expect(input.frameRate).toBeCloseTo(29.97, 2)
  })

  it('rejects invalid frame rates', () => {
    expect(() => ltcFrameAdapter({ ...base, frameRate: 0 })).toThrow(/positive frameRate/)
    expect(() => mtcFrameAdapter({ ...base, frameRate: -1 })).toThrow(/positive frameRate/)
  })

  it('passes uncertainty and offset through', () => {
    const input = ltcFrameAdapter({
      ...base,
      offsetUs: 25_000,
      uncertaintyUs: 5_000,
      driftEstimate: 0.00001
    })
    expect(input.offsetUs).toBe(25_000)
    expect(input.uncertaintyUs).toBe(5_000)
    expect(input.driftEstimate).toBeCloseTo(0.00001, 6)
  })
})
