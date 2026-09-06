/**
 * Minimal workspace pop-out bootstrap (VRS-195).
 * Dockview injects #dv-popout-window into document.body on load.
 */

import './assets/main.css'
import 'dockview-react/dist/styles/dockview.css'
import './workspace/dockviewTheme.css'
import { createPopoutThemeController } from './workspace/popoutThemeController'

const theme = createPopoutThemeController()

const api = window.api
if (api?.settings?.get) {
  void api.settings.get().then((res) => {
    if (res.success && res.data?.theme) {
      theme.apply(res.data.theme)
    }
  })
}

if (api?.workspacePopout?.onThemeSync) {
  api.workspacePopout.onThemeSync((next) => {
    theme.apply(next)
  })
}
