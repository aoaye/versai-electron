import {
  computeOutputMonitorLayout,
  MIN_MONITOR_WIDTH,
  SIDE_BY_SIDE_MIN_WIDTH
} from '../../../src/renderer/src/components/workspace/outputMonitorLayout'

describe('computeOutputMonitorLayout', () => {
  it('returns null when dimensions are missing or below 2px', () => {
    expect(computeOutputMonitorLayout({ width: 0, height: 0 })).toBeNull()
    expect(computeOutputMonitorLayout({ width: 1, height: 400 })).toBeNull()
    expect(computeOutputMonitorLayout({ width: 300, height: 1 })).toBeNull()
  })

  it('uses stacked mode below SIDE_BY_SIDE_MIN_WIDTH and shrinks monitors when height decreases', () => {
    const collapsed = computeOutputMonitorLayout({ width: 300, height: 600 })
    const expanded = computeOutputMonitorLayout({ width: 300, height: 340 })

    expect(collapsed?.mode).toBe('stacked')
    expect(expanded?.mode).toBe('stacked')
    expect(expanded!.monitorWidth).toBeLessThan(collapsed!.monitorWidth)
    expect(expanded!.monitorHeight).toBeLessThan(collapsed!.monitorHeight)
    expect(Math.round(expanded!.monitorWidth * (9 / 16))).toBe(expanded!.monitorHeight)
  })

  it('switches to side-by-side mode at or above SIDE_BY_SIDE_MIN_WIDTH', () => {
    const wide = computeOutputMonitorLayout({ width: SIDE_BY_SIDE_MIN_WIDTH + 60, height: 300 })
    expect(wide?.mode).toBe('side-by-side')
    expect(wide!.monitorWidth).toBeGreaterThanOrEqual(MIN_MONITOR_WIDTH)
    expect(Math.round(wide!.monitorWidth * (9 / 16))).toBe(wide!.monitorHeight)
  })

  it('accounts for extra preview header height and clamps to MIN_MONITOR_WIDTH', () => {
    const standard = computeOutputMonitorLayout({ width: 320, height: 360 })
    const withExtra = computeOutputMonitorLayout({
      width: 320,
      height: 360,
      hasExtraPreviewHeader: true
    })
    expect(withExtra!.monitorHeight).toBeLessThanOrEqual(standard!.monitorHeight)

    const tiny = computeOutputMonitorLayout({ width: 200, height: 120 })
    expect(tiny?.monitorWidth).toBe(MIN_MONITOR_WIDTH)
  })

  it('uses full stage dimensions without splitting in singleMonitor mode (CLN-23)', () => {
    const dual = computeOutputMonitorLayout({ width: 320, height: 420 })
    const single = computeOutputMonitorLayout({ width: 320, height: 420, singleMonitor: true })
    expect(single?.mode).toBe('stacked')
    expect(single!.monitorWidth).toBeGreaterThan(dual!.monitorWidth)
    expect(Math.round(single!.monitorWidth * (9 / 16))).toBe(single!.monitorHeight)
  })
})
