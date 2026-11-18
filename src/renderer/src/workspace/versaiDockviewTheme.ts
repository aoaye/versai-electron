/**
 * VersAI Dockview theme — maps design tokens onto Dockview CSS variables.
 */

import { themeGithubDarkSpaced, type DockviewTheme } from 'dockview-react'

/** Theme class applied with Dockview base styles. */
export const VERSAI_DOCKVIEW_THEME_CLASS = 'dockview-theme-versai'

export type VersaiDockviewThemeOptions = {
  colorScheme?: 'dark' | 'light'
}

export function createVersaiDockviewTheme(options: VersaiDockviewThemeOptions = {}): DockviewTheme {
  return {
    ...themeGithubDarkSpaced,
    name: 'versai',
    className: VERSAI_DOCKVIEW_THEME_CLASS,
    colorScheme: options.colorScheme ?? 'dark',
    gap: 6,
    edgeGroupCollapsedSize: 36,
    dndOverlayMounting: 'absolute',
    dndPanelOverlay: 'group',
    dndTabIndicator: 'line',
    dndOverlayBorder: '2px solid var(--dv-drag-over-border-color)',
    tabAnimation: 'smooth'
  }
}
