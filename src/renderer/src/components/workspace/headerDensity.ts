export type HeaderDensity = {
  iconOnly: boolean
  timerCollapsed: boolean
  searchCollapsed: boolean
  overflowMenu: boolean
}

/** Header `clientWidth` thresholds. Sequential as width decreases — not viewport breakpoints. */
export const HEADER_ICON_ONLY_BELOW_PX = 1400
export const HEADER_TIMER_COLLAPSE_BELOW_PX = 1260
export const HEADER_SEARCH_COLLAPSE_BELOW_PX = 1140
export const HEADER_OVERFLOW_BELOW_PX = 1040

/**
 * Density from the workspace header's own width.
 * Width `<= 0` (first paint / unknown) uses the most compact stage so controls
 * do not overlap before ResizeObserver fires.
 */
export function headerDensityFromWidth(headerWidthPx: number): HeaderDensity {
  const unknown = !Number.isFinite(headerWidthPx) || headerWidthPx <= 0
  return {
    iconOnly: unknown || headerWidthPx < HEADER_ICON_ONLY_BELOW_PX,
    timerCollapsed: unknown || headerWidthPx < HEADER_TIMER_COLLAPSE_BELOW_PX,
    searchCollapsed: unknown || headerWidthPx < HEADER_SEARCH_COLLAPSE_BELOW_PX,
    overflowMenu: unknown || headerWidthPx < HEADER_OVERFLOW_BELOW_PX
  }
}
