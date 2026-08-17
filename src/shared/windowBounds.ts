import type { WindowState } from './types'

/**
 * Main-window floor after VRS-090 shrink guards + header degradation.
 *
 * Width: 320px left + 300px right + a usable center column + `main` padding/borders.
 * Height: TitleBar + workspace header + footer + padding + 260px bottom browser
 * + LeftPanelStack 150px×2 with room for the no-plan banner.
 * Matches the existing store default so older 1024×768 restores stay valid.
 */
export const MAIN_WINDOW_MIN_WIDTH = 1024
export const MAIN_WINDOW_MIN_HEIGHT = 768

function clampDimension(value: number | undefined, minimum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return minimum
  }
  return Math.max(value, minimum)
}

/** Clamp restored bounds to the main-window floor. Does not touch x/y. */
export function clampWindowState(
  state: WindowState
): WindowState & { width: number; height: number } {
  return {
    ...state,
    width: clampDimension(state.width, MAIN_WINDOW_MIN_WIDTH),
    height: clampDimension(state.height, MAIN_WINDOW_MIN_HEIGHT)
  }
}
