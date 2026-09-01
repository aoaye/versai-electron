/**
 * VersAI Dockview theme — maps design tokens onto Dockview CSS variables.
 */

import { themeDark, type DockviewTheme } from 'dockview-react'

/** Theme class applied with Dockview base styles. */
export const VERSAI_DOCKVIEW_THEME_CLASS = 'dockview-theme-versai'

export function createVersaiDockviewTheme(): DockviewTheme {
  return {
    ...themeDark,
    name: 'versai',
    className: VERSAI_DOCKVIEW_THEME_CLASS
  }
}
