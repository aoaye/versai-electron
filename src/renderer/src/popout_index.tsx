/**
 * Minimal workspace pop-out bootstrap (VRS-195).
 * Dockview injects #dv-popout-window into document.body on load.
 */

import './assets/main.css'
import 'dockview-react/dist/styles/dockview.css'
import './workspace/dockviewTheme.css'

function applyThemeClass(theme: 'dark' | 'light' | 'system'): void {
  const root = document.documentElement
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const isDark = theme === 'dark' || (theme === 'system' && systemDark)
  root.classList.toggle('dark', isDark)
  root.classList.toggle('light', !isDark)
}

window.api.settings.get().then((res) => {
  if (res.success && res.data?.theme) {
    applyThemeClass(res.data.theme)
  }
})

window.api.workspacePopout.onThemeSync((theme) => {
  applyThemeClass(theme)
})
