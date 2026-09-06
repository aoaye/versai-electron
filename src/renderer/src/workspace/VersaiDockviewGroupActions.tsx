import React, { useCallback, useEffect, useState } from 'react'
import type { IDockviewHeaderActionsProps } from 'dockview-react'
import { ArrowsIn, ArrowsOut, ArrowSquareOut } from '@phosphor-icons/react'
import {
  maximizeWorkspacePanel,
  workspaceGroupHeaderActions,
  type WorkspaceGroupLocation
} from './workspacePanelActions'

/**
 * Group tab-strip actions (VRS-327): maximize/restore and pop-out/redock.
 *
 * Surfaces actions that already exist in the tab context menu and Workspace
 * menu (VRS-192 / VRS-195); policy comes from the panel registry, so a panel
 * that may not be maximized or popped out shows no control.
 */
export function VersaiDockviewGroupActions({
  api,
  containerApi,
  activePanel,
  group,
  location
}: IDockviewHeaderActionsProps): React.JSX.Element | null {
  // Per-group, not containerApi.hasMaximizedGroup(): that is true whenever *any*
  // group is maximized, which would mislabel every other group's control.
  const [isMaximized, setIsMaximized] = useState(() => api.isMaximized())

  useEffect(() => {
    const disposables = [
      containerApi.onDidMaximizedGroupChange(() => {
        setIsMaximized(api.isMaximized())
      }),
      api.onDidLocationChange(() => {
        setIsMaximized(api.isMaximized())
      })
    ]
    return () => {
      for (const d of disposables) d.dispose()
    }
  }, [api, containerApi])

  const onToggleMaximize = useCallback(() => {
    // maximizeWorkspacePanel re-checks registry policy and toggles on the
    // panel's own group.
    if (activePanel) maximizeWorkspacePanel(activePanel)
  }, [activePanel])

  const onTogglePopout = useCallback(() => {
    if (api.location.type === 'popout') {
      api.moveTo({ position: 'right' })
      return
    }
    void containerApi.addPopoutGroup(group)
  }, [api, containerApi, group])

  // Dockview supplies `location` and re-renders header actions when it changes;
  // `api` is read at render time, so neither needs its own state.
  // Edge (auto-hide) groups have no room for actions; the demo omits them too.
  const resolvedLocation = (location?.type ?? api.location.type) as WorkspaceGroupLocation
  if (resolvedLocation === 'edge') return null

  // Registry policy *and* the location gate both come from the shared helper, so
  // this header cannot drift from the tab context menu or the Workspace menu.
  const { canMaximize, canPopOut, title } = workspaceGroupHeaderActions(
    activePanel?.id,
    resolvedLocation
  )
  const isPopout = resolvedLocation === 'popout'
  if (!canMaximize && !canPopOut) return null

  const maximizeLabel = isMaximized ? `Restore ${title}` : `Maximize ${title}`
  const popoutLabel = isPopout ? `Dock ${title} back` : `Pop out ${title}`

  return (
    <div className="versai-dockview-group-actions" data-testid="dockview-group-actions">
      {canMaximize ? (
        // The accessible name carries the state ("Maximize" / "Restore"), so no
        // aria-pressed: the pair would announce as "Restore …, pressed".
        <button
          type="button"
          className="versai-dockview-icon-button"
          title={maximizeLabel}
          aria-label={maximizeLabel}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onToggleMaximize()
          }}
        >
          {isMaximized ? (
            <ArrowsIn size={14} weight="bold" aria-hidden />
          ) : (
            <ArrowsOut size={14} weight="bold" aria-hidden />
          )}
        </button>
      ) : null}
      {canPopOut ? (
        <button
          type="button"
          className="versai-dockview-icon-button"
          title={popoutLabel}
          aria-label={popoutLabel}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onTogglePopout()
          }}
        >
          <ArrowSquareOut size={14} weight="bold" aria-hidden />
        </button>
      ) : null}
    </div>
  )
}
