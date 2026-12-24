import {
  audioSampleAdapter,
  ltcFrameAdapter,
  mtcFrameAdapter,
  wallClockAdapter
} from '../../../src/shared/serviceClockAdapters'
import type {
  ClockMappingSegment,
  ClockMappingSegmentInput
} from '../../../src/shared/serviceClockMapping'
import { createReviewClock } from '../../../src/shared/serviceReview/dualClock'

function segment(input: ClockMappingSegmentInput): ClockMappingSegment {
  return { id: 'seg', createdAt: new Date(0), closedAt: null, observationEndUs: null, ...input }
}

const startedAt = '2026-03-16T00:59:59.500+01:00'
const base = { serviceRunId: 'run', sourceId: 'a', serviceUsAnchor: 1_000_000 }
const ltc = segment(ltcFrameAdapter({ ...base, frameAnchor: 25, frameRate: 25 }))
const mtc = segment(
  mtcFrameAdapter({ ...base, frameAnchor: 1800, frameRate: 29.97, dropFrame: true })
)

describe('Service Review clocks', () => {
  it.each([
    { source: 'Wall UTC', absolute: '00:00:00:15', clockMappingSegments: [] },
    { source: 'LTC', absolute: '00:00:01:00', clockMappingSegments: [ltc] },
    { source: 'MTC', absolute: '00:01:00:02', clockMappingSegments: [mtc] }
  ])('trim does not move $source time', ({ source, absolute, clockMappingSegments }) => {
    const options = { startedAt, clockMappingSegments }
    const before = createReviewClock(options)
    const after = createReviewClock({ ...options, trimStartMs: 1000, trimEndMs: 2000 })
    expect(before.resolve(1_000_000)).toMatchObject({ relativeMs: 1000, absolute, source })
    expect(after.resolve(1_000_000)).toMatchObject({
      relativeMs: 0,
      absolute,
      source,
      inWindow: true
    })
    expect(after.resolve(999_999).inWindow).toBe(false)
    expect(after.resolve(1_999_999)).toMatchObject({ relativeMs: 999, inWindow: true })
    expect(after.resolve(2_000_000).inWindow).toBe(false)
  })

  it('respects fractional projection, offset, drift and midnight wrap', () => {
    const clock = createReviewClock({
      startedAt,
      clockMappingSegments: [
        {
          ...ltc,
          sourceAnchor: 24 * 86400 - 23976,
          frameRate: 23.976,
          offsetUs: 500_000,
          driftEstimate: 0.001
        }
      ]
    })
    expect(clock.resolve(1_002_500_000)).toMatchObject({ source: 'LTC', absolute: '00:00:00:00' })
  })

  it('falls back to a UTC mapping on hardware gaps, collisions and invalid rates', () => {
    const wall = segment(wallClockAdapter({ ...base, wallMsAnchor: 3600000 }))
    const clock = createReviewClock({
      startedAt,
      clockMappingSegments: [
        wall,
        { ...ltc, observationEndUs: 2_000_000 },
        { ...mtc, observationEndUs: 1_500_000 },
        { ...ltc, observationStartUs: 3_000_000, frameRate: 60 }
      ]
    })
    expect(clock.resolve(0).absolute).toBe('23:59:59:15')
    expect(clock.resolve(1_000_000)).toMatchObject({ source: 'Wall UTC', absolute: '01:00:00:00' })
    expect(clock.resolve(1_500_000).source).toBe('LTC')
    expect(clock.resolve(2_000_000).absolute).toBe('01:00:01:00')
    expect(clock.resolve(3_000_000).source).toBe('Wall UTC')
  })

  it('does not fabricate time for unknown service starts or malformed input', () => {
    const clock = createReviewClock({ startedAt: 'invalid' })
    expect(clock.resolve(0)).toMatchObject({ source: 'Unavailable', absolute: '—' })
    expect(clock.resolve(NaN).inWindow).toBe(false)
  })

  it('converts original playback both ways and falls back to origin outside coverage', () => {
    const audio = segment(
      audioSampleAdapter({ ...base, sampleAnchor: 0, sampleRate: 48000, driftEstimate: 0.001 })
    )
    const options = {
      startedAt,
      recordingSampleRate: 48000,
      recordingOriginUs: 900_000,
      trimStartMs: 5000
    }
    const clock = createReviewClock({
      ...options,
      clockMappingSegments: [{ ...audio, observationEndUs: 5_000_000 }]
    })
    expect(clock.toServiceUs(2)).toBe(3_002_000)
    expect(clock.toSeconds(3_002_000)).toBeCloseTo(2)
    expect(clock.toServiceUs(6)).toBe(6_900_000)
    expect(clock.toSeconds(6_900_000)).toBe(6)
    expect(clock.toSeconds(0)).toBe(0)
    const overlap = createReviewClock({
      ...options,
      clockMappingSegments: [audio, { ...audio, sourceId: 'other' }]
    })
    expect(overlap.toServiceUs(2)).toBe(2_900_000)
    expect(overlap.toSeconds(2_900_000)).toBe(2)
  })
})
