import {
  elapsedMs,
  formatMemorySample,
  readJsHeapMemory,
  startPerfTimer
} from '../../src/renderer/src/boot/perfMetrics'

describe('perfMetrics helpers', () => {
  it('elapsedMs rounds non-negative deltas', () => {
    expect(elapsedMs(1000, () => 1425.4)).toBe(425)
    expect(elapsedMs(2000, () => 1500)).toBe(0)
  })

  it('startPerfTimer returns elapsed via end()', () => {
    let now = 10
    const timer = startPerfTimer(() => now)
    now = 55
    expect(timer.end()).toBe(45)
  })

  it('formatMemorySample omits optional js heap when absent', () => {
    expect(
      formatMemorySample({
        rss: 1,
        heapTotal: 2,
        heapUsed: 3,
        external: 4,
        arrayBuffers: 5
      })
    ).toEqual({
      rss: 1,
      heapTotal: 2,
      heapUsed: 3,
      external: 4,
      arrayBuffers: 5
    })
  })

  it('formatMemorySample includes js heap when present', () => {
    expect(
      formatMemorySample({
        rss: 1,
        heapTotal: 2,
        heapUsed: 3,
        external: 4,
        arrayBuffers: 5,
        jsHeapUsedSize: 9,
        jsHeapTotalSize: 10
      })
    ).toMatchObject({ jsHeapUsedSize: 9, jsHeapTotalSize: 10 })
  })

  it('readJsHeapMemory returns empty without performance.memory', () => {
    expect(readJsHeapMemory(undefined)).toEqual({})
    expect(readJsHeapMemory({})).toEqual({})
  })

  it('readJsHeapMemory maps Chromium memory fields', () => {
    expect(
      readJsHeapMemory({
        memory: { usedJSHeapSize: 11, totalJSHeapSize: 22 }
      })
    ).toEqual({ jsHeapUsedSize: 11, jsHeapTotalSize: 22 })
  })
})
