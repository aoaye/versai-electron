import {
  absoluteFrameFromComponents,
  componentsFromAbsoluteFrame,
  detectDayWrap,
  framesPerDay,
  nominalFramesPerSecond,
  type TimeCodeFrameRate,
  type TimecodeComponents
} from '../../../src/shared/timeCode'

describe('SMPTE time-code math', () => {
  const rates: Array<{ rate: TimeCodeFrameRate; dropFrame: boolean; label: string }> = [
    { rate: 23.976, dropFrame: false, label: '23.976' },
    { rate: 24, dropFrame: false, label: '24' },
    { rate: 25, dropFrame: false, label: '25' },
    { rate: 29.97, dropFrame: false, label: '29.97-ND' },
    { rate: 29.97, dropFrame: true, label: '29.97-DF' },
    { rate: 30, dropFrame: false, label: '30' }
  ]

  it.each(rates)('round-trips components at rate $label', ({ rate, dropFrame }) => {
    const samples: TimecodeComponents[] = [
      { hours: 0, minutes: 0, seconds: 0, frames: 0, frameRate: rate, dropFrame },
      {
        hours: 0,
        minutes: 0,
        seconds: 1,
        frames: Math.min(1, nominalFramesPerSecond(rate) - 1),
        frameRate: rate,
        dropFrame
      },
      {
        hours: 1,
        minutes: 15,
        seconds: 30,
        frames: Math.min(10, nominalFramesPerSecond(rate) - 1),
        frameRate: rate,
        dropFrame
      },
      { hours: 5, minutes: 0, seconds: 0, frames: 0, frameRate: rate, dropFrame },
      {
        hours: 23,
        minutes: 59,
        seconds: 59,
        frames: nominalFramesPerSecond(rate) - 1,
        frameRate: rate,
        dropFrame
      }
    ]
    for (const components of samples) {
      const abs = absoluteFrameFromComponents(components)
      const back = componentsFromAbsoluteFrame(abs, rate, dropFrame)
      expect(back.hours).toBe(components.hours)
      expect(back.minutes).toBe(components.minutes)
      expect(back.seconds).toBe(components.seconds)
      expect(back.frames).toBe(components.frames)
      expect(back.dropFrame).toBe(dropFrame)
    }
  })

  it('handles 29.97 drop-frame skip fixtures', () => {
    // The two labels 00:01:00:00 and 00:01:00:01 must not exist. The first
    // frame of minute 01 is 00:01:00:02. Physical frame 1800 → 00:01:00:02.
    expect(() =>
      absoluteFrameFromComponents({
        hours: 0,
        minutes: 1,
        seconds: 0,
        frames: 0,
        frameRate: 29.97,
        dropFrame: true
      })
    ).toThrow()
    expect(() =>
      absoluteFrameFromComponents({
        hours: 0,
        minutes: 1,
        seconds: 0,
        frames: 1,
        frameRate: 29.97,
        dropFrame: true
      })
    ).toThrow()
    expect(
      absoluteFrameFromComponents({
        hours: 0,
        minutes: 1,
        seconds: 0,
        frames: 2,
        frameRate: 29.97,
        dropFrame: true
      })
    ).toBe(1800)
    // Tenth minutes do NOT skip.
    expect(
      absoluteFrameFromComponents({
        hours: 0,
        minutes: 10,
        seconds: 0,
        frames: 0,
        frameRate: 29.97,
        dropFrame: true
      })
    ).toBe(17982)
    // Boundary near end of a tenth-minute group: 00:09:59:29.
    expect(
      absoluteFrameFromComponents({
        hours: 0,
        minutes: 9,
        seconds: 59,
        frames: 29,
        frameRate: 29.97,
        dropFrame: true
      })
    ).toBe(17981)
    // Hour boundary: 01:00:00:00 is 6 * 17982 frames.
    expect(
      absoluteFrameFromComponents({
        hours: 1,
        minutes: 0,
        seconds: 0,
        frames: 0,
        frameRate: 29.97,
        dropFrame: true
      })
    ).toBe(107892)
    // Reverse also matches.
    expect(componentsFromAbsoluteFrame(1800, 29.97, true).minutes).toBe(1)
    expect(componentsFromAbsoluteFrame(1800, 29.97, true).frames).toBe(2)
    expect(componentsFromAbsoluteFrame(17982, 29.97, true).minutes).toBe(10)
    expect(componentsFromAbsoluteFrame(107892, 29.97, true).hours).toBe(1)
  })

  it('wraps the day at framesPerDay boundaries', () => {
    for (const { rate, dropFrame } of rates) {
      const perDay = framesPerDay(rate, dropFrame)
      const wrapped = componentsFromAbsoluteFrame(perDay, rate, dropFrame)
      expect(wrapped.hours).toBe(0)
      expect(wrapped.minutes).toBe(0)
      expect(wrapped.seconds).toBe(0)
      expect(wrapped.frames).toBe(0)
    }
  })

  it('detects mid-day wrap between successive counters', () => {
    // 23:59:59:29 → 00:00:00:00 at 30 fps ND
    const perDay = framesPerDay(30, false)
    const late = perDay - 1
    const early = 0
    expect(detectDayWrap(late, early, perDay)).toBe(true)
    // A small backwards jitter should NOT be flagged as wrap.
    expect(detectDayWrap(100, 98, perDay)).toBe(false)
  })

  it('produces valid frames for every 29.97 DF minute boundary in an hour', () => {
    for (let m = 1; m < 60; m += 1) {
      const isTenth = m % 10 === 0
      const frames = isTenth ? 0 : 2
      const components: TimecodeComponents = {
        hours: 0,
        minutes: m,
        seconds: 0,
        frames,
        frameRate: 29.97,
        dropFrame: true
      }
      expect(() => absoluteFrameFromComponents(components)).not.toThrow()
    }
  })
})
