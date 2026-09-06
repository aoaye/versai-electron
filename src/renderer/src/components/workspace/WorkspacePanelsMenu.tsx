import React, { useMemo } from 'react'
import { SquaresFour } from '@phosphor-icons/react'
import type { WorkspacePanelId } from '../../../../shared/workspacePanels'
import { Button, Dropdown, type DropdownItem } from '../ui'
import {
  listWorkspaceMenuEntries,
  workspaceActivePanelActions,
  type WorkspaceGroupLocation
} from '../../workspace/workspacePanelActions'

export interface WorkspacePanelsMenuProps {
  presentIds: readonly WorkspacePanelId[]
  onSelectPanel: (id: WorkspacePanelId) => void
  onMaximizeActive?: () => void
  onFloatActive?: () => void
  onHideActive?: () => void
  onResetLayout?: () => void
  activePanelId?: WorkspacePanelId | null
  /** Where the active panel's group lives; gates maximize (VRS-327). */
  activePanelLocation?: WorkspaceGroupLocation | null
  /** Compact icon-only trigger for dense headers. */
  iconOnly?: boolean
}

/**
 * Thin Workspace / Panels menu (VRS-192 / VRS-193).
 * Lists registry titles; selecting focuses a visible panel or reveals a hidden one.
 * Active-panel actions + Reset Workspace Layout.
 */
export function WorkspacePanelsMenu({
  presentIds,
  onSelectPanel,
  onMaximizeActive,
  onFloatActive,
  onHideActive,
  onResetLayout,
  activePanelId = null,
  activePanelLocation = null,
  iconOnly = false
}: WorkspacePanelsMenuProps): React.JSX.Element {
  const present = useMemo(() => new Set(presentIds), [presentIds])
  const activeActions = useMemo(
    () => workspaceActivePanelActions(activePanelId, activePanelLocation),
    [activePanelId, activePanelLocation]
  )

  const items: DropdownItem[] = useMemo(() => {
    const panelItems: DropdownItem[] = listWorkspaceMenuEntries(present).map((entry) => ({
      id: entry.id,
      label: entry.present ? entry.title : `${entry.title} (hidden)`,
      onClick: () => onSelectPanel(entry.id)
    }))

    const actions: DropdownItem[] = []
    if (onMaximizeActive) {
      actions.push({
        id: 'maximize-active',
        label: activeActions.title ? `Maximize ${activeActions.title}` : 'Maximize active panel',
        onClick: onMaximizeActive,
        disabled: !activeActions.canMaximize,
        separatorBefore: true
      })
    }
    if (onFloatActive) {
      actions.push({
        id: 'float-active',
        label: activeActions.title ? `Float ${activeActions.title}` : 'Float active panel',
        onClick: onFloatActive,
        disabled: !activeActions.canFloat
      })
    }
    if (onHideActive) {
      actions.push({
        id: 'hide-active',
        label: activeActions.canHide
          ? `Hide ${activeActions.title ?? 'panel'}`
          : 'Hide active panel',
        onClick: onHideActive,
        disabled: !activeActions.canHide
      })
    }
    if (onResetLayout) {
      actions.push({
        id: 'reset-layout',
        label: 'Reset Workspace Layout…',
        onClick: onResetLayout,
        separatorBefore: true
      })
    }

    return [...panelItems, ...actions]
  }, [
    present,
    onSelectPanel,
    onMaximizeActive,
    onFloatActive,
    onHideActive,
    onResetLayout,
    activeActions
  ])

  return (
    <Dropdown
      align="right"
      contentClassName="w-56 bg-background-elevated border-border-subtle z-[110]"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title="Workspace panels"
          aria-label="Workspace panels"
          data-testid="workspace-panels-menu"
          className="text-[11px] font-semibold h-7 flex items-center gap-xs text-text-secondary hover:text-text-primary"
        >
          <SquaresFour size={13} weight="bold" />
          {!iconOnly && <span>Panels</span>}
        </Button>
      }
      items={items}
    />
  )
}
