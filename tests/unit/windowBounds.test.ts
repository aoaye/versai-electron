import {
  MAIN_WINDOW_MIN_HEIGHT,
  MAIN_WINDOW_MIN_WIDTH,
  fitOperatorWindow,
  clampWindowState
} from '../../src/shared/windowBounds'

describe('clampWindowState', () => {
  it('raises width and height that sit below the minimum', () => {
    expect(clampWindowState({ width: 800, height: 600, x: 12, y: 24 })).toEqual({
      width: MAIN_WINDOW_MIN_WIDTH,
      height: MAIN_WINDOW_MIN_HEIGHT,
      x: 12,
      y: 24
    })
  })

  it('leaves sizes at the minimum unchanged', () => {
    expect(
      clampWindowState({ width: MAIN_WINDOW_MIN_WIDTH, height: MAIN_WINDOW_MIN_HEIGHT })
    ).toEqual({
      width: MAIN_WINDOW_MIN_WIDTH,
      height: MAIN_WINDOW_MIN_HEIGHT
    })
  })

  it('leaves sizes above the minimum unchanged', () => {
    expect(clampWindowState({ width: 1920, height: 1080, isMaximized: true })).toEqual({
      width: 1920,
      height: 1080,
      isMaximized: true
    })
  })

  it('treats missing, zero, and negative dimensions as the minimum', () => {
    expect(clampWindowState({})).toEqual({
      width: MAIN_WINDOW_MIN_WIDTH,
      height: MAIN_WINDOW_MIN_HEIGHT
    })
    expect(clampWindowState({ width: 0, height: -40 })).toEqual({
      width: MAIN_WINDOW_MIN_WIDTH,
      height: MAIN_WINDOW_MIN_HEIGHT
    })
  })

  it('preserves isMaximized and does not clamp x/y', () => {
    expect(
      clampWindowState({
        width: 500,
        height: 500,
        x: -80,
        y: 0,
        isMaximized: true
      })
    ).toEqual({
      width: MAIN_WINDOW_MIN_WIDTH,
      height: MAIN_WINDOW_MIN_HEIGHT,
      x: -80,
      y: 0,
      isMaximized: true
    })
  })
})

describe('fitOperatorWindow', () => {
  it('fits a saved desktop onto a shorter laptop work area', () => {
    expect(
      fitOperatorWindow(
        { x: 0, y: 0, width: 1920, height: 1080, isMaximized: true },
        { x: 0, y: 32, width: 1366, height: 696 }
      )
    ).toEqual({ x: 0, y: 32, width: 1366, height: 696, isMaximized: true })
  })
  it('preserves negative coordinates on a left-hand display and avoids its dock', () => {
    expect(
      fitOperatorWindow(
        { x: -1100, y: 400, width: 1040, height: 810 },
        { x: -1600, y: 20, width: 1600, height: 880 }
      )
    ).toEqual({ x: -1100, y: 90, width: 1040, height: 810 })
  })
  it('centers a fresh window in the usable area', () => {
    expect(fitOperatorWindow({}, { x: 0, y: 32, width: 1440, height: 868 })).toEqual({
      x: 208,
      y: 82,
      width: 1024,
      height: 768
    })
  })
})
