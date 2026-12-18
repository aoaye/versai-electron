/**
 * Minimal workspace pop-out bootstrap (VRS-195).
 * Dockview injects #dv-popout-window into document.body on load.
 */

import './assets/main.css'
import 'dockview-react/dist/styles/dockview.css'
import './workspace/dockviewTheme.css'

import { applyOperatorTheme } from './operatorTheme'
import { normalizeAppearance, type OperatorTheme } from '../../shared/operatorAppearance'

const media = window.matchMedia('(prefers-color-scheme: dark)')
let current: OperatorTheme | undefined
function sync(theme: OperatorTheme): void {
  current = theme
  applyOperatorTheme(theme, media.matches)
}
media.addEventListener('change', () => {
  if (current) sync(current)
})
window.api.workspacePopout.onThemeSync(sync)
window.api.settings.get().then((res) => {
  if (!current && res.success && res.data)
    sync({ mode: res.data.theme, appearance: normalizeAppearance(res.data.operatorAppearance) })
})
