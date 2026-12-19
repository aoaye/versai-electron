import type { WindowState } from './types'

/**
 * Main-window floor after VRS-090 shrink guards + header degradation.
 *
 * Width: usable Dockview columns for Agenda, Library, Editor, and Preview.
 * Height: TitleBar + workspace header + footer + padding + Media Browser strip
 * with room for the no-plan banner.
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

type WorkArea = { x: number; y: number; width: number; height: number }

/** Keep the complete operator window reachable after monitor or desktop scale changes. */
export function fitOperatorWindow(
  state: WindowState,
  area: WorkArea
): WorkArea & { isMaximized?: boolean } {
  const size = clampWindowState(state)
  const width = Math.min(size.width, area.width)
  const height = Math.min(size.height, area.height)
  function position(value: number | undefined, origin: number, spare: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return origin + Math.floor(spare / 2)
    return Math.max(origin, Math.min(Math.round(value), origin + spare))
  }
  return {
    ...state,
    width,
    height,
    x: position(state.x, area.x, area.width - width),
    y: position(state.y, area.y, area.height - height)
  }
}
