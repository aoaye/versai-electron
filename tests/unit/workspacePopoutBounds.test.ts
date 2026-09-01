import {
  clampWorkspacePopoutBounds,
  recoverWorkspacePopoutBounds,
  toRelativeBounds,
  fromRelativeBounds
} from '../../src/shared/workspacePopoutBounds'

const primary = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  isPrimary: true
}

const secondary = {
  id: 2,
  bounds: { x: 1920, y: 0, width: 1920, height: 1080 },
  isPrimary: false
}

describe('workspacePopoutBounds (VRS-195)', () => {
  it('clamps oversized bounds to the work area minimum', () => {
    const clamped = clampWorkspacePopoutBounds(
      { x: -500, y: -500, width: 4000, height: 3000 },
      primary.bounds
    )
    expect(clamped.x).toBeGreaterThanOrEqual(0)
    expect(clamped.y).toBeGreaterThanOrEqual(0)
    expect(clamped.width).toBeLessThanOrEqual(1920)
    expect(clamped.height).toBeLessThanOrEqual(1080)
    expect(clamped.width).toBeGreaterThanOrEqual(320)
  })

  it('round-trips relative bounds on the same display', () => {
    const absolute = { x: 100, y: 200, width: 800, height: 600 }
    const relative = toRelativeBounds(absolute, primary.bounds)
    const back = fromRelativeBounds(relative, primary.bounds)
    expect(back.x).toBeCloseTo(absolute.x)
    expect(back.y).toBeCloseTo(absolute.y)
    expect(back.width).toBeCloseTo(absolute.width)
  })

  it('falls back to primary when recorded display is missing', () => {
    const result = recoverWorkspacePopoutBounds({
      displays: [primary, secondary],
      displayId: 99,
      relativeBounds: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }
    })
    expect(result.displayId).toBe(1)
    expect(result.bounds.width).toBeGreaterThan(0)
  })

  it('centers a fallback window when position is invalid', () => {
    const result = recoverWorkspacePopoutBounds({
      displays: [primary],
      displayId: 1,
      position: { x: Number.NaN, y: Number.NaN, width: 10, height: 10 }
    })
    expect(result.usedFallback).toBe(true)
    expect(result.bounds.width).toBeGreaterThanOrEqual(320)
  })
})
