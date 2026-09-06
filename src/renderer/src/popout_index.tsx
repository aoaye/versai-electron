/**
 * Minimal workspace pop-out bootstrap (VRS-195).
 * Dockview injects #dv-popout-window into document.body on load.
 */

import './assets/main.css'
import 'dockview-react/dist/styles/dockview.css'
import './workspace/dockviewTheme.css'
import { syncDockviewThemeClasses } from './workspace/versaiDockviewTheme'

const POPOUT_CONTAINER_ID = 'dv-popout-window'

let isDarkTheme = true

function resolveIsDark(theme: 'dark' | 'light' | 'system'): boolean {
  if (theme === 'system') return window.matchMedia('(prefers-color-scheme: dark)').matches
  return theme === 'dark'
}

/**
 * Dockview copies only the first `dockview-theme-*` class onto the pop-out
 * container and never refreshes it, so keep both the spaced base and the VersAI
 * token class in sync here (VRS-327).
 */
function applyDockviewTheme(): void {
  syncDockviewThemeClasses(document.body, isDarkTheme)
  const container = document.getElementById(POPOUT_CONTAINER_ID)
  if (container) syncDockviewThemeClasses(container, isDarkTheme)
}

function applyTheme(theme: 'dark' | 'light' | 'system'): void {
  isDarkTheme = resolveIsDark(theme)
  const root = document.documentElement
  root.classList.toggle('dark', isDarkTheme)
  root.classList.toggle('light', !isDarkTheme)
  applyDockviewTheme()
}

// The container is appended asynchronously once the pop-out document loads.
const containerObserver = new MutationObserver(() => {
  const container = document.getElementById(POPOUT_CONTAINER_ID)
  if (container) syncDockviewThemeClasses(container, isDarkTheme)
})
containerObserver.observe(document.body, { childList: true, subtree: false })

window.api.settings.get().then((res) => {
  if (res.success && res.data?.theme) {
    applyTheme(res.data.theme)
  }
})

window.api.workspacePopout.onThemeSync((theme) => {
  applyTheme(theme)
})
