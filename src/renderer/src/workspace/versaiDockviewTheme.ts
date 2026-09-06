/**
 * VersAI Dockview theme — maps design tokens onto Dockview CSS variables.
 *
 * Composed from Dockview's spaced themes (VRS-327) so groups get the upstream
 * gutter/rounding contract, then overridden with VersAI tokens by
 * `dockviewTheme.css`. The spaced base also carries the DnD overlay flags that
 * make drop targets read per-group rather than per-content-area.
 */

import { themeAbyssSpaced, themeLightSpaced, type DockviewTheme } from 'dockview-react'

/** Token override class, applied after the upstream spaced class. */
export const VERSAI_DOCKVIEW_THEME_CLASS = 'dockview-theme-versai'

/**
 * Collapsed size for a group reduced to its tab strip.
 * Must not be smaller than the spaced tab strip height, or the group clips its
 * own header. Kept in sync with `--dv-tabs-and-actions-container-height`.
 */
export const WORKSPACE_COLLAPSED_STRIP_PX = 44

export function createVersaiDockviewTheme(isDark: boolean): DockviewTheme {
  const base = isDark ? themeAbyssSpaced : themeLightSpaced
  return {
    ...base,
    name: isDark ? 'versai-dark' : 'versai-light',
    className: `${base.className} ${VERSAI_DOCKVIEW_THEME_CLASS}`
  }
}

/** Theme classes for a colour scheme, in cascade order. */
export function versaiDockviewThemeClasses(isDark: boolean): string[] {
  return createVersaiDockviewTheme(isDark).className.split(' ').filter(Boolean)
}

/**
 * Reconcile Dockview theme classes on an element (VRS-327).
 *
 * Pop-out windows need this because Dockview resolves the theme for a pop-out
 * with `getDockviewTheme`, which copies only the *first* `dockview-theme-*`
 * class onto the pop-out container. That drops the VersAI token class, and the
 * copied class is never refreshed when the operator changes theme. Replacing the
 * whole set keeps a pop-out consistent with the main window.
 */
export function syncDockviewThemeClasses(element: Element, isDark: boolean): void {
  const next = versaiDockviewThemeClasses(isDark)
  const stale = Array.from(element.classList).filter(
    (cls) => cls.startsWith('dockview-theme-') && !next.includes(cls)
  )
  if (stale.length > 0) element.classList.remove(...stale)
  element.classList.add(...next)
}
