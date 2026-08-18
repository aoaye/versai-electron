export type PaneDensity = 'comfortable' | 'compact' | 'icon-only'

/** Container-query thresholds for workspace panes. Widths are the pane's own box. */
export const PANE_DENSITY_BREAKPOINTS = {
  compact: 420,
  iconOnly: 300
} as const

/**
 * Complete class strings so Tailwind JIT can emit the matching `@container` rules.
 * Keep the pixel values aligned with `PANE_DENSITY_BREAKPOINTS`.
 */
export const PANE_DENSITY_CLASS = {
  labelVisible: 'hidden @[301px]:inline',
  iconOnly: '@[301px]:hidden',
  compactOnly: '@[421px]:hidden',
  comfortableOnly: 'hidden @[421px]:inline',
  padding: 'p-2xs @[301px]:p-xs',
  badge:
    'rounded-full bg-action-primary/10 px-[5px] py-[5px] text-[8px] font-extrabold tabular-nums text-action-primary @[301px]:px-xs @[301px]:py-[2px] @[301px]:text-[9px]'
} as const

export function getPaneDensity(width: number): PaneDensity {
  if (!Number.isFinite(width) || width <= PANE_DENSITY_BREAKPOINTS.iconOnly) return 'icon-only'
  if (width <= PANE_DENSITY_BREAKPOINTS.compact) return 'compact'
  return 'comfortable'
}
