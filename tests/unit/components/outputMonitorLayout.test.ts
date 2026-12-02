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

  it('respects configured 4:3, 16:10, 32:9, and portrait 9:16 aspect ratios within bounds (UI-23)', () => {
    const fourThree = computeOutputMonitorLayout({ width: 320, height: 480, aspectRatio: 4 / 3 })
    expect(Math.round(fourThree!.monitorWidth * (3 / 4))).toBe(fourThree!.monitorHeight)

    const sixteenTen = computeOutputMonitorLayout({ width: 520, height: 320, aspectRatio: 16 / 10 })
    expect(Math.round(sixteenTen!.monitorWidth * (10 / 16))).toBe(sixteenTen!.monitorHeight)

    const ultrawide = computeOutputMonitorLayout({ width: 520, height: 320, aspectRatio: 32 / 9 })
    expect(Math.round(ultrawide!.monitorWidth * (9 / 32))).toBe(ultrawide!.monitorHeight)

    const portrait = computeOutputMonitorLayout({ width: 300, height: 340, aspectRatio: 9 / 16 })
    expect(portrait!.monitorHeight).toBeLessThanOrEqual(113)
    expect(portrait!.monitorWidth).toBeLessThanOrEqual(portrait!.monitorHeight)

    const extremePortrait = computeOutputMonitorLayout({
      width: 320,
      height: 180,
      aspectRatio: 0.25
    })
    expect(extremePortrait!.monitorHeight).toBeLessThanOrEqual(33)
    expect(extremePortrait!.monitorWidth).toBe(8)

    const shortSquare = computeOutputMonitorLayout({ width: 450, height: 120, aspectRatio: 1 })
    expect(shortSquare?.mode).toBe('side-by-side')
    expect(shortSquare?.monitorHeight).toBeLessThanOrEqual(72)
    expect(shortSquare?.monitorWidth).toBe(shortSquare?.monitorHeight)
  })
})
