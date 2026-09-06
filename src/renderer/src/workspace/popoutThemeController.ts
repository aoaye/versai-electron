/**
 * Theme application for workspace pop-out windows (VRS-195 / VRS-327).
 *
 * Lives outside the pop-out bootstrap so the behaviour is testable: pop-outs are
 * a separate document that Dockview themes only once, at creation, so keeping
 * them in step with the main window is real logic rather than wiring.
 */

import { syncDockviewThemeClasses } from './versaiDockviewTheme'

export type PopoutThemeSetting = 'dark' | 'light' | 'system'

const POPOUT_CONTAINER_ID = 'dv-popout-window'
const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'

export type PopoutThemeController = {
  /** Apply a theme setting, resolving `system` against this window's scheme. */
  apply: (theme: PopoutThemeSetting) => void
  /** Re-apply the current setting, e.g. once Dockview appends its container. */
  refresh: () => void
  isDark: () => boolean
  dispose: () => void
}

export function createPopoutThemeController(
  win: Window & typeof globalThis = window
): PopoutThemeController {
  const doc = win.document
  let setting: PopoutThemeSetting = 'system'

  const schemeQuery =
    typeof win.matchMedia === 'function' ? win.matchMedia(SYSTEM_DARK_QUERY) : null

  const resolveIsDark = (theme: PopoutThemeSetting): boolean => {
    if (theme === 'system') return schemeQuery?.matches ?? true
    return theme === 'dark'
  }

  // Resolved, not assumed dark: the first paint happens before the stored
  // setting arrives over IPC, and on a light OS a hardcoded default would flash
  // dark chrome — or stay dark for good if no setting is ever delivered.
  let isDark = resolveIsDark('system')

  const paint = (): void => {
    doc.documentElement.classList.toggle('dark', isDark)
    doc.documentElement.classList.toggle('light', !isDark)
    // Dockview copies only the first `dockview-theme-*` class onto the pop-out
    // container and never refreshes it, so reconcile the whole set here.
    syncDockviewThemeClasses(doc.body, isDark)
    const container = doc.getElementById(POPOUT_CONTAINER_ID)
    if (container) syncDockviewThemeClasses(container, isDark)
  }

  const apply = (theme: PopoutThemeSetting): void => {
    setting = theme
    isDark = resolveIsDark(theme)
    paint()
  }

  // Under Theme: System an OS scheme change leaves the stored setting string
  // untouched, so no theme-sync IPC arrives and the pop-out would keep the old
  // scheme. Watch this window's own media query instead.
  const onSchemeChange = (): void => {
    if (setting === 'system') apply('system')
  }
  schemeQuery?.addEventListener('change', onSchemeChange)

  // Dockview appends its container asynchronously after the document loads.
  // Kept observing for the window's lifetime so a re-created container is still
  // themed; the callback is one getElementById over direct body children.
  const containerObserver = new win.MutationObserver(() => {
    const container = doc.getElementById(POPOUT_CONTAINER_ID)
    if (container) syncDockviewThemeClasses(container, isDark)
  })
  containerObserver.observe(doc.body, { childList: true, subtree: false })

  paint()

  return {
    apply,
    refresh: paint,
    isDark: () => isDark,
    dispose: () => {
      schemeQuery?.removeEventListener('change', onSchemeChange)
      containerObserver.disconnect()
    }
  }
}
