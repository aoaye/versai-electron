/**
 * Policy-gated Dockview panel actions (VRS-192).
 * Pure helpers stay testable without mounting Dockview.
 */

import type {
  BuiltInContextMenuItem,
  DockviewApi,
  IDockviewPanel,
  ReactContextMenuItemConfig
} from 'dockview-react'
import {
  WORKSPACE_PANEL_DEFINITIONS,
  getWorkspacePanelDefinition,
  isWorkspacePanelId,
  type WorkspacePanelId
} from '../../../shared/workspacePanels'

export type WorkspacePanelPresence = ReadonlySet<WorkspacePanelId>

export type WorkspaceTabContextMenuItem = BuiltInContextMenuItem | ReactContextMenuItemConfig

/** Where a panel's group currently lives, per Dockview's group location. */
export type WorkspaceGroupLocation = 'grid' | 'floating' | 'popout' | 'edge'

/**
 * Dockview's `maximize()` returns early for any group not docked in the grid,
 * so every surface that offers maximize has to gate on location as well as
 * registry policy — otherwise floating and popped-out groups get a control that
 * silently does nothing (VRS-327).
 */
export function canMaximizeWorkspacePanel(
  panelId: string,
  location: WorkspaceGroupLocation = 'grid'
): boolean {
  if (!isWorkspacePanelId(panelId)) return false
  if (location !== 'grid') return false
  return getWorkspacePanelDefinition(panelId).maximizable
}

/**
 * Resolve context-menu items with a live hide callback bound to the panel.
 * Excludes closeAll / closeOthers (destructive for live production).
 */
export function resolveWorkspaceTabContextMenuItems(
  panel: IDockviewPanel,
  hidePanel: (panel: IDockviewPanel) => void
): WorkspaceTabContextMenuItem[] {
  if (!isWorkspacePanelId(panel.id)) return []
  const def = getWorkspacePanelDefinition(panel.id)
  const items: WorkspaceTabContextMenuItem[] = []
  if (canMaximizeWorkspacePanel(panel.id, panel.api.location.type as WorkspaceGroupLocation)) {
    items.push('maximize')
  }
  if (def.floatable) items.push('float')
  if (def.popOutEligible) items.push('popout')
  if (def.closePolicy === 'hide') {
    if (items.length > 0) items.push('separator')
    items.push({
      label: 'Hide',
      action: () => hidePanel(panel)
    })
  }
  return items
}

/** Shape-only check for tests (no live panel). */
export function describeWorkspaceTabContextMenu(
  panelId: string,
  location: WorkspaceGroupLocation = 'grid'
): Array<string | { label: string }> {
  if (!isWorkspacePanelId(panelId)) return []
  const def = getWorkspacePanelDefinition(panelId)
  const items: Array<string | { label: string }> = []
  if (canMaximizeWorkspacePanel(panelId, location)) items.push('maximize')
  if (def.floatable) items.push('float')
  if (def.popOutEligible) items.push('popout')
  if (def.closePolicy === 'hide') {
    if (items.length > 0) items.push('separator')
    items.push({ label: 'Hide' })
  }
  return items
}

export function canHideWorkspacePanel(panelId: string): boolean {
  return isWorkspacePanelId(panelId) && getWorkspacePanelDefinition(panelId).closePolicy === 'hide'
}

/** Prefer attaching beside a stable neighbor when re-adding a hidden panel. */
export function revealPositionForPanel(
  api: Pick<DockviewApi, 'getPanel'>,
  id: WorkspacePanelId
):
  | { referencePanel: string; direction: 'left' | 'right' | 'above' | 'below' | 'within' }
  | undefined {
  const def = getWorkspacePanelDefinition(id)
  switch (def.defaultRegion) {
    case 'left':
      if (api.getPanel('editor-viewer')) {
        return { referencePanel: 'editor-viewer', direction: 'left' }
      }
      break
    case 'right':
      if (api.getPanel('editor-viewer')) {
        return { referencePanel: 'editor-viewer', direction: 'right' }
      }
      break
    case 'bottom':
      if (api.getPanel('editor-viewer')) {
        return { referencePanel: 'editor-viewer', direction: 'below' }
      }
      break
    case 'center':
      if (api.getPanel('editor-viewer') && (id === 'service-review' || id === 'archive')) {
        return { referencePanel: 'editor-viewer', direction: 'within' }
      }
      break
  }
  const anyPresent =
    api.getPanel('editor-viewer') ??
    api.getPanel('output-preview') ??
    api.getPanel('service-flow') ??
    api.getPanel('media-browser')
  if (anyPresent) {
    return { referencePanel: anyPresent.id, direction: 'right' }
  }
  return undefined
}

/**
 * Focus an existing panel or re-add a hidden singleton at a recoverable position.
 */
export function focusOrRevealWorkspacePanel(
  api: DockviewApi,
  id: WorkspacePanelId
): IDockviewPanel {
  const existing = api.getPanel(id)
  if (existing) {
    existing.api.setActive()
    return existing
  }
  const def = getWorkspacePanelDefinition(id)
  const position = revealPositionForPanel(api, id)
  return api.addPanel({
    id: def.id,
    component: def.componentKey,
    title: def.title,
    minimumWidth: def.minWidthPx,
    minimumHeight: def.minHeightPx,
    position
  })
}

/**
 * Focus the panel content root only when focus is outside that panel.
 * Never steals focus from an already-focused descendant (text entry, buttons).
 */
export function focusWorkspacePanelContent(
  panelId: WorkspacePanelId,
  root?: ParentNode | null,
  activeElement: Element | null = typeof document !== 'undefined' ? document.activeElement : null
): boolean {
  const host = (root ?? document).querySelector(
    `[data-workspace-panel="${panelId}"]`
  ) as HTMLElement | null
  if (!host) return false
  if (activeElement && host.contains(activeElement) && activeElement !== host) {
    return false
  }
  if (!host.hasAttribute('tabindex')) {
    host.tabIndex = -1
  }
  host.focus({ preventScroll: true })
  return true
}

export function listWorkspaceMenuEntries(presence: WorkspacePanelPresence): Array<{
  id: WorkspacePanelId
  title: string
  present: boolean
}> {
  return WORKSPACE_PANEL_DEFINITIONS.map((d) => ({
    id: d.id,
    title: d.title,
    present: presence.has(d.id)
  }))
}

/** Enablement for Panels-menu actions tied to the Dockview active panel. */
export function workspaceActivePanelActions(
  activeId: WorkspacePanelId | null,
  location: WorkspaceGroupLocation = 'grid'
): {
  canMaximize: boolean
  canFloat: boolean
  canHide: boolean
  title: string | null
} {
  if (!activeId) {
    return { canMaximize: false, canFloat: false, canHide: false, title: null }
  }
  const def = getWorkspacePanelDefinition(activeId)
  return {
    canMaximize: canMaximizeWorkspacePanel(activeId, location),
    canFloat: def.floatable,
    canHide: def.closePolicy === 'hide',
    title: def.title
  }
}

/**
 * Enablement for the group tab-strip header actions (VRS-327).
 * Document panels and unknown ids get no actions, matching the tab context menu.
 */
export function workspaceGroupHeaderActions(
  activePanelId: string | undefined | null,
  location: WorkspaceGroupLocation = 'grid'
): {
  canMaximize: boolean
  canPopOut: boolean
  title: string | null
} {
  if (!activePanelId || !isWorkspacePanelId(activePanelId)) {
    return { canMaximize: false, canPopOut: false, title: null }
  }
  const def = getWorkspacePanelDefinition(activePanelId)
  return {
    canMaximize: canMaximizeWorkspacePanel(activePanelId, location),
    canPopOut: def.popOutEligible,
    title: def.title
  }
}

/** Apply settings-driven Live transcript collapse without remounting Dockview. */
export function applyLiveTranscriptVisibility(
  api: Pick<DockviewApi, 'getPanel'>,
  visible: boolean
): void {
  const live = api.getPanel('live-transcript')
  if (!live) return
  const def = getWorkspacePanelDefinition('live-transcript')
  if (!visible) {
    live.api.setConstraints({ minimumHeight: 0, maximumHeight: 0 })
    live.api.setSize({ height: 0 })
    return
  }
  live.api.setConstraints({
    minimumHeight: def.minHeightPx,
    maximumHeight: Number.MAX_SAFE_INTEGER
  })
  if (def.defaultCollapsed) {
    live.api.setSize({ height: 40 })
  }
}

export function maximizeWorkspacePanel(panel: IDockviewPanel): void {
  // Restoring is always allowed: a maximized group reports location 'grid'
  // anyway, but exiting must never be blocked by the entry gate.
  if (panel.api.isMaximized()) {
    if (!isWorkspacePanelId(panel.id)) return
    panel.api.exitMaximized()
    return
  }
  if (!canMaximizeWorkspacePanel(panel.id, panel.api.location.type as WorkspaceGroupLocation)) {
    return
  }
  panel.api.maximize()
}

export function floatWorkspacePanel(api: DockviewApi, panel: IDockviewPanel): void {
  if (!isWorkspacePanelId(panel.id)) return
  if (!getWorkspacePanelDefinition(panel.id).floatable) return
  if (panel.api.location.type === 'floating') return
  api.addFloatingGroup(panel)
}
