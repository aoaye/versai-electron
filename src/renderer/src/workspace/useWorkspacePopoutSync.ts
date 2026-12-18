import { useSettingsStore } from '../stores/settingsStore'
import { useEffect, useRef } from 'react'
import type { WorkspaceLayoutSnapshot } from '../../../shared/workspaceLayoutSnapshot'
import type { WorkspacePopoutPersistedMeta } from '../../../shared/workspacePopoutBounds'

export function useWorkspacePopoutSync(options: {
  theme: 'dark' | 'light' | 'system'
  layoutSnapshot: WorkspaceLayoutSnapshot | null | undefined
  onPopoutsMetaChange?: (popouts: WorkspacePopoutPersistedMeta[]) => void
}): void {
  const { theme, layoutSnapshot, onPopoutsMetaChange } = options
  const appearance = useSettingsStore((s) => s.operatorAppearance)
  const onPopoutsMetaChangeRef = useRef(onPopoutsMetaChange)
  useEffect(() => {
    onPopoutsMetaChangeRef.current = onPopoutsMetaChange
  }, [onPopoutsMetaChange])

  useEffect(() => {
    window.api.workspacePopout.broadcastTheme({ mode: theme, appearance })
  }, [theme, appearance])

  useEffect(() => {
    const popouts = layoutSnapshot?.popouts
    if (popouts && popouts.length > 0) {
      void window.api.workspacePopout.setPendingBounds(popouts)
    }
  }, [layoutSnapshot?.popouts])

  useEffect(() => {
    return window.api.workspacePopout.onBoundsChanged((entries) => {
      onPopoutsMetaChangeRef.current?.(entries)
    })
  }, [])

  useEffect(() => {
    return window.api.workspacePopout.onRedockAll(() => {
      // Dockview redocks on pop-out window close; no-op hook for future explicit API.
    })
  }, [])

  useEffect(() => {
    if (!window.api.display?.onDisplaysChanged) return
    return window.api.display.onDisplaysChanged(() => {
      void window.api.workspacePopout.relocateAll()
    })
  }, [])
}
