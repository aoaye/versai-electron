import { clipTime, validClip, followClip } from '../../src/shared/clip'
const clip = { start: 3, end: 9, level: 60, fade: 2, rewind: false }
test('validate and bound seeks', () => {
  expect(validClip(clip, 9)).toBe(true)
  expect(validClip(clip, 8)).toBe(false)
  expect(validClip({ ...clip, fade: 7 }, 10)).toBe(false)
  expect(clipTime(2, clip)).toBe(3)
  expect(clipTime(11, clip)).toBe(9)
})
test.each([
  [true, false, 3],
  [false, false, 9],
  [false, true, 3]
] as const)('loop %s rewind %s', (loop, rewind, end) => {
  jest.useFakeTimers()
  try {
    const el = Object.assign(new EventTarget(), {
      duration: 15,
      currentTime: 8,
      pause: jest.fn()
    }) as unknown as HTMLMediaElement
    const stop = followClip(el, { ...clip, rewind }, loop)
    expect(el.volume).toBeCloseTo(0.3)
    el.currentTime = 9.1
    jest.advanceTimersByTime(35)
    expect(el.pause).toHaveBeenCalledTimes(loop ? 0 : 1)
    expect(el.currentTime).toBe(end)
    stop()
    expect(jest.getTimerCount()).toBe(0)
  } finally {
    jest.useRealTimers()
  }
})
