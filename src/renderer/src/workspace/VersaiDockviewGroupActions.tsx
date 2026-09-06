import React, { useCallback, useEffect, useState } from 'react'
import type { IDockviewHeaderActionsProps } from 'dockview-react'
import { ArrowsIn, ArrowsOut, ArrowSquareOut } from '@phosphor-icons/react'
import { maximizeWorkspacePanel, workspaceGroupHeaderActions } from './workspacePanelActions'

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
  const [locationType, setLocationType] = useState(() => api.location.type)

  useEffect(() => {
    const disposables = [
      containerApi.onDidMaximizedGroupChange(() => {
        setIsMaximized(api.isMaximized())
      }),
      api.onDidLocationChange(() => {
        setLocationType(api.location.type)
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

  // Edge (auto-hide) groups have no room for actions; the demo omits them too.
  const resolvedLocation = location?.type ?? locationType
  if (resolvedLocation === 'edge') return null

  const policy = workspaceGroupHeaderActions(activePanel?.id)
  const isPopout = resolvedLocation === 'popout'
  // Dockview only maximizes groups docked in the grid, so offering it on a
  // floating or popped-out group would be a control that does nothing.
  const canMaximize = policy.canMaximize && resolvedLocation === 'grid'
  const canPopOut = policy.canPopOut
  const title = policy.title
  if (!canMaximize && !canPopOut) return null

  const maximizeLabel = isMaximized ? `Restore ${title}` : `Maximize ${title}`
  const popoutLabel = isPopout ? `Dock ${title} back` : `Pop out ${title}`

  return (
    <div className="versai-dockview-group-actions" data-testid="dockview-group-actions">
      {canMaximize ? (
        <button
          type="button"
          className="versai-dockview-group-action"
          title={maximizeLabel}
          aria-label={maximizeLabel}
          aria-pressed={isMaximized}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onToggleMaximize()
          }}
        >
          {isMaximized ? (
            <ArrowsIn size={12} weight="bold" aria-hidden />
          ) : (
            <ArrowsOut size={12} weight="bold" aria-hidden />
          )}
        </button>
      ) : null}
      {canPopOut ? (
        <button
          type="button"
          className="versai-dockview-group-action"
          title={popoutLabel}
          aria-label={popoutLabel}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onTogglePopout()
          }}
        >
          <ArrowSquareOut size={12} weight="bold" aria-hidden />
        </button>
      ) : null}
    </div>
  )
}
