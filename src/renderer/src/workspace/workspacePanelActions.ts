/**
 * Policy-gated Dockview panel actions (VRS-192 / UI-02).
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

export const COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX = 40

const DEFAULT_EXPANDED_PANEL_HEIGHT_PX = 260

const LEFT_STACK_PANEL_IDS: readonly WorkspacePanelId[] = [
  'service-flow',
  'library-browser',
  'live-transcript'
]

type DockviewConstraints = {
  minimumHeight?: number
  maximumHeight?: number
  minimumWidth?: number
  maximumWidth?: number
}

type DockviewGroupLike = {
  isDisposed?: boolean
  element?: HTMLElement | null
  panels?: ReadonlyArray<{ id: string }>
  api?: {
    height?: number
    setSize?: (size: { height: number }) => void
    setConstraints?: (constraints: DockviewConstraints) => void
  }
}

type DockviewPanelWithGroup = {
  id: string
  params?: Record<string, unknown>
  minimumHeight?: number
  maximumHeight?: number
  group?: DockviewGroupLike
  api: {
    height?: number
    location?: { type?: string }
    group?: DockviewGroupLike
    getParameters?: () => Record<string, unknown>
    updateParameters?: (params: Record<string, unknown>) => void
    setConstraints?: (constraints: DockviewConstraints) => void
    setSize?: (event: { width?: number; height?: number }) => void
    setActive?: () => void
  }
}

export type PanelCollapseMeta = {
  collapsed?: boolean
  expandedHeight?: number
}

const panelCollapseMetaFallback = new WeakMap<object, PanelCollapseMeta>()

function resolvePanelGroup(panel: unknown): DockviewGroupLike | undefined {
  if (!panel || typeof panel !== 'object') return undefined
  const typed = panel as Partial<DockviewPanelWithGroup>
  return typed.group ?? typed.api?.group
}

function resolvePanelGroupHeight(panel: DockviewPanelWithGroup): number | undefined {
  const group = resolvePanelGroup(panel)
  if (typeof group?.api?.height === 'number' && group.api.height > 0) {
    return group.api.height
  }
  if (typeof panel.api.height === 'number' && panel.api.height > 0) {
    return panel.api.height
  }
  return undefined
}

export function readPanelCollapseMeta(
  panel: Pick<IDockviewPanel, 'id' | 'api'> | DockviewPanelWithGroup
): PanelCollapseMeta {
  const typed = panel as DockviewPanelWithGroup
  const fromGetParams = typed.api?.getParameters?.() as
    | { versaiCollapsed?: unknown; versaiExpandedHeight?: unknown }
    | undefined
  const fromPropParams = typed.params as
    | { versaiCollapsed?: unknown; versaiExpandedHeight?: unknown }
    | undefined
  const fallback = panelCollapseMetaFallback.get(panel as object)

  const collapsed =
    typeof fromGetParams?.versaiCollapsed === 'boolean'
      ? fromGetParams.versaiCollapsed
      : typeof fromPropParams?.versaiCollapsed === 'boolean'
        ? fromPropParams.versaiCollapsed
        : fallback?.collapsed

  const expandedHeight =
    typeof fromGetParams?.versaiExpandedHeight === 'number' &&
    Number.isFinite(fromGetParams.versaiExpandedHeight)
      ? fromGetParams.versaiExpandedHeight
      : typeof fromPropParams?.versaiExpandedHeight === 'number' &&
          Number.isFinite(fromPropParams.versaiExpandedHeight)
        ? fromPropParams.versaiExpandedHeight
        : fallback?.expandedHeight

  return { collapsed, expandedHeight }
}

export function writePanelCollapseMeta(
  panel: Pick<IDockviewPanel, 'id' | 'api'> | DockviewPanelWithGroup,
  patch: PanelCollapseMeta
): void {
  const typed = panel as DockviewPanelWithGroup
  const prev = readPanelCollapseMeta(typed)
  const next: PanelCollapseMeta = {
    collapsed: patch.collapsed !== undefined ? patch.collapsed : prev.collapsed,
    expandedHeight: patch.expandedHeight !== undefined ? patch.expandedHeight : prev.expandedHeight
  }
  panelCollapseMetaFallback.set(panel as object, next)
  const existingParams = typed.api?.getParameters?.() ?? typed.params ?? {}
  typed.api?.updateParameters?.({
    ...existingParams,
    ...(typeof next.collapsed === 'boolean' ? { versaiCollapsed: next.collapsed } : {}),
    ...(typeof next.expandedHeight === 'number'
      ? { versaiExpandedHeight: next.expandedHeight }
      : {})
  })
}

/**
 * Apply constraints to both the panel mock API and the owning Dockview group API.
 * Live dockview-core only reads `_explicitConstraints` on DockviewGroupPanel, not DockviewPanel.
 */
export function setPanelGroupConstraints(
  panel: DockviewPanelWithGroup | Pick<IDockviewPanel, 'id' | 'api'>,
  constraints: DockviewConstraints
): void {
  const api = (panel as DockviewPanelWithGroup).api
  api.setConstraints?.(constraints)
  const group = resolvePanelGroup(panel)
  group?.api?.setConstraints?.(constraints)
}

/**
 * Only vertically stacked workspace regions (`left` stack and `bottom` media dock)
 * support collapsing to a header bar. Standalone full-height columns (`right` output-preview)
 * and `center` editor/review/archive workspaces cannot collapse.
 */
export function canCollapseWorkspacePanel(panelId: string): boolean {
  if (!isWorkspacePanelId(panelId)) return false
  const region = getWorkspacePanelDefinition(panelId).defaultRegion
  return region === 'left' || region === 'bottom'
}

function groupBlocksCollapse(panel: DockviewPanelWithGroup): boolean {
  if (panel.api.location?.type === 'floating' || panel.api.location?.type === 'popout') {
    return true
  }
  const group = resolvePanelGroup(panel)
  return Boolean(
    group?.panels?.some(
      (p) =>
        p.id === 'editor-viewer' ||
        p.id === 'output-preview' ||
        p.id === 'service-review' ||
        p.id === 'diagnostics'
    )
  )
}

function isPanelInLiveVerticalStack(panel: DockviewPanelWithGroup): boolean {
  const group = resolvePanelGroup(panel)
  const groupEl = group?.element
  if (!groupEl || !groupEl.parentElement?.classList.contains('dv-view')) {
    // Unit-test mocks without Dockview's .dv-view wrapper are treated as stack-eligible.
    return true
  }
  const viewEl = groupEl.parentElement
  const viewContainer = viewEl.parentElement
  const splitContainer = viewContainer?.parentElement
  if (!splitContainer?.classList.contains('dv-vertical') || !viewContainer) {
    return false
  }
  let visibleCount = 0
  for (let i = 0; i < viewContainer.children.length; i += 1) {
    const child = viewContainer.children.item(i) as HTMLElement | null
    if (!child) continue
    if (child.style.height !== '0px') {
      visibleCount += 1
    }
  }
  return visibleCount >= 2
}

export function isWorkspacePanelCollapsibleNow(
  panel: Pick<IDockviewPanel, 'id' | 'api'> | DockviewPanelWithGroup
): boolean {
  const typed = panel as DockviewPanelWithGroup
  if (!canCollapseWorkspacePanel(typed.id)) return false
  if (groupBlocksCollapse(typed)) return false
  return isPanelInLiveVerticalStack(typed)
}

export function isWorkspacePanelCollapsed(
  panel: Pick<IDockviewPanel, 'id' | 'api'> | DockviewPanelWithGroup
): boolean {
  const group = resolvePanelGroup(panel)
  const attr = group?.element?.getAttribute('data-collapsed')
  if (attr === 'true') return true
  if (attr === 'false') return false

  const meta = readPanelCollapseMeta(panel)
  if (typeof meta.collapsed === 'boolean') {
    return meta.collapsed
  }

  const typed = panel as DockviewPanelWithGroup
  const height = resolvePanelGroupHeight(typed)
  if (typeof height === 'number' && height > 0) {
    return height <= COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX + 4
  }
  return false
}

function isPanelPresentAndVisibleInStack(
  panel: IDockviewPanel | undefined,
  excludingGroup: DockviewGroupLike | undefined
): panel is IDockviewPanel {
  if (!panel) return false
  const typed = panel as unknown as DockviewPanelWithGroup
  if (excludingGroup && resolvePanelGroup(typed) === excludingGroup) return false
  if (typed.api.location?.type === 'floating' || typed.api.location?.type === 'popout') {
    return false
  }
  const group = resolvePanelGroup(typed)
  const rawH = group?.api?.height ?? typed.api.height
  if (rawH === 0) return false
  if (typed.minimumHeight === 0 && typed.maximumHeight === 0) return false
  return true
}

function groupMinimumHeight(group: DockviewGroupLike | undefined, fallback: number): number {
  return (group?.panels ?? []).reduce((max, p) => {
    return isWorkspacePanelId(p.id)
      ? Math.max(max, getWorkspacePanelDefinition(p.id).minHeightPx)
      : max
  }, fallback)
}

export function setWorkspacePanelCollapsed(
  panel: IDockviewPanel | DockviewPanelWithGroup,
  collapsed: boolean,
  restoreHeightPx?: number,
  api?: Pick<DockviewApi, 'getPanel' | 'panels'>
): boolean {
  const typed = panel as DockviewPanelWithGroup
  const group = resolvePanelGroup(typed)

  if (collapsed) {
    if (!isWorkspacePanelCollapsibleNow(typed)) {
      return false
    }

    if (
      api?.getPanel &&
      isWorkspacePanelId(typed.id) &&
      getWorkspacePanelDefinition(typed.id).defaultRegion === 'left'
    ) {
      const otherLeftPanels = LEFT_STACK_PANEL_IDS.filter((id) => id !== typed.id)
        .map((id) => api.getPanel(id))
        .filter((p): p is IDockviewPanel => isPanelPresentAndVisibleInStack(p, group))

      if (otherLeftPanels.length === 0) {
        return false
      }
      const anyExpandedSibling = otherLeftPanels.some((p) => !isWorkspacePanelCollapsed(p))
      if (!anyExpandedSibling) {
        setWorkspacePanelCollapsed(otherLeftPanels[0], false)
      }
    }

    const currentHeight = resolvePanelGroupHeight(typed)
    const prevMeta = readPanelCollapseMeta(typed)
    const expandedHeight =
      typeof currentHeight === 'number' && currentHeight > COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX + 8
        ? currentHeight
        : prevMeta.expandedHeight

    setPanelGroupConstraints(typed, {
      minimumHeight: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX,
      maximumHeight: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX
    })
    group?.element?.setAttribute?.('data-collapsed', 'true')
    writePanelCollapseMeta(typed, { collapsed: true, expandedHeight })
    typed.api.setSize?.({ height: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX })
    return true
  }

  const prevMeta = readPanelCollapseMeta(typed)
  group?.element?.setAttribute?.('data-collapsed', 'false')
  writePanelCollapseMeta(typed, { collapsed: false, expandedHeight: prevMeta.expandedHeight })
  if (!isWorkspacePanelId(typed.id)) {
    return false
  }
  const def = getWorkspacePanelDefinition(typed.id)
  const groupMinHeight = groupMinimumHeight(group, def.minHeightPx)
  const targetHeight = Math.max(
    groupMinHeight,
    restoreHeightPx ?? prevMeta.expandedHeight ?? DEFAULT_EXPANDED_PANEL_HEIGHT_PX
  )
  setPanelGroupConstraints(typed, {
    minimumHeight: groupMinHeight,
    maximumHeight: Number.MAX_SAFE_INTEGER
  })
  typed.api.setSize?.({ height: targetHeight })
  return false
}

export function toggleWorkspacePanelCollapsed(
  panel: IDockviewPanel | DockviewPanelWithGroup,
  api?: Pick<DockviewApi, 'getPanel' | 'panels'>
): boolean {
  return setWorkspacePanelCollapsed(panel, !isWorkspacePanelCollapsed(panel), undefined, api)
}

/**
 * Restore collapsed group constraints and DOM attributes immediately after `api.fromJSON(...)`.
 */
export function restoreCollapsedWorkspacePanels(
  api: Pick<DockviewApi, 'panels' | 'getPanel'>
): void {
  const panels = api.panels ?? []
  for (const panel of panels) {
    const typed = panel as unknown as DockviewPanelWithGroup
    if (!isWorkspacePanelId(typed.id)) continue
    const meta = readPanelCollapseMeta(typed)
    if (meta.collapsed === false) {
      const def = getWorkspacePanelDefinition(typed.id)
      const group = resolvePanelGroup(typed)
      setPanelGroupConstraints(typed, {
        minimumHeight: def.minHeightPx,
        maximumHeight: Number.MAX_SAFE_INTEGER
      })
      group?.element?.setAttribute?.('data-collapsed', 'false')
    }
  }

  for (const panel of panels) {
    const typed = panel as unknown as DockviewPanelWithGroup
    if (!canCollapseWorkspacePanel(typed.id)) continue
    const meta = readPanelCollapseMeta(typed)
    const wasSerializedCollapsed =
      meta.collapsed === true ||
      (meta.collapsed === undefined &&
        typeof typed.minimumHeight === 'number' &&
        typeof typed.maximumHeight === 'number' &&
        typed.minimumHeight > 0 &&
        typed.maximumHeight <= COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX)
    if (wasSerializedCollapsed) {
      setWorkspacePanelCollapsed(typed, true, undefined, api)
    }
  }
}

/**
 * Re-sync group collapsed DOM attributes and expand panels that were dragged into
 * floating windows, merged into an ineligible group, or resized open externally.
 */
export function reconcileCollapsedWorkspacePanels(
  api: Pick<DockviewApi, 'panels'> & Partial<Pick<DockviewApi, 'getPanel'>>
): void {
  for (const panel of api.panels ?? []) {
    const typed = panel as unknown as DockviewPanelWithGroup
    const group = resolvePanelGroup(typed)
    const attrCollapsed = group?.element?.getAttribute('data-collapsed') === 'true'
    const height = resolvePanelGroupHeight(typed)
    const heightIncreasedExternally =
      attrCollapsed &&
      typeof height === 'number' &&
      height > COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX + 8
    const ineligible = !isWorkspacePanelCollapsibleNow(typed)

    if (
      (attrCollapsed || isWorkspacePanelCollapsed(typed)) &&
      (ineligible || heightIncreasedExternally)
    ) {
      setWorkspacePanelCollapsed(
        typed,
        false,
        heightIncreasedExternally ? height : undefined,
        api.getPanel ? (api as Pick<DockviewApi, 'panels' | 'getPanel'>) : undefined
      )
      continue
    }

    if (group?.element) {
      const collapsed = isWorkspacePanelCollapsed(typed)
      const desired = collapsed ? 'true' : 'false'
      if (group.element.getAttribute('data-collapsed') !== desired) {
        group.element.setAttribute('data-collapsed', desired)
      }
    }
  }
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
  if (def.maximizable) items.push('maximize')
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
  panelId: string
): Array<string | { label: string }> {
  if (!isWorkspacePanelId(panelId)) return []
  const def = getWorkspacePanelDefinition(panelId)
  const items: Array<string | { label: string }> = []
  if (def.maximizable) items.push('maximize')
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
  if (id === 'diagnostics' && api.getPanel('output-preview'))
    return { referencePanel: 'output-preview', direction: 'below' }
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
      if (api.getPanel('editor-viewer') && (id === 'service-review' || id === 'diagnostics')) {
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
    if (isWorkspacePanelCollapsed(existing)) {
      setWorkspacePanelCollapsed(existing, false, undefined, api)
    }
    existing.api.setActive()
    return existing
  }
  const def = getWorkspacePanelDefinition(id)
  const position = revealPositionForPanel(api, id)
  // Adding a sibling redistributes the stack before the transcript sees the new panel.
  if (id === 'scripture-suggestions') {
    const live = api.getPanel('live-transcript')
    if (live && live.api.isVisible && !isWorkspacePanelCollapsed(live)) {
      const height = resolvePanelGroupHeight(live)
      if (height && height > SLIM_TRANSCRIPT_HEIGHT) beforeSuggestions.set(live, height)
    }
  }
  const added = api.addPanel({
    id: def.id,
    component: def.componentKey,
    title: def.title,
    minimumWidth: def.minWidthPx,
    minimumHeight: def.minHeightPx,
    position
  })
  if (id === 'media-browser' && position?.direction === 'below') {
    // Show one complete row of decks even when the file toolbar wraps.
    added.api.setSize({ height: Math.max(260, Math.round(api.height * 0.32)) })
  }
  return added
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
  // A deferred panel activation can run after its menu or dialog has taken focus in a portal.
  if (
    activeElement?.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')
  )
    return false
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
export function workspaceActivePanelActions(activeId: WorkspacePanelId | null): {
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
    canMaximize: def.maximizable,
    canFloat: def.floatable,
    canHide: def.closePolicy === 'hide',
    title: def.title
  }
}

const SLIM_TRANSCRIPT_HEIGHT = 88
const beforeSuggestions = new WeakMap<IDockviewPanel, number>()

/** Temporarily fit the active transcript tab without changing its collapse preference. */
export function applySlimTranscriptHeight(panel: IDockviewPanel): () => void {
  const group = resolvePanelGroup(panel)
  const height = beforeSuggestions.get(panel) ?? resolvePanelGroupHeight(panel)
  beforeSuggestions.delete(panel)
  if (panel.id !== 'live-transcript' || !height || !isWorkspacePanelCollapsibleNow(panel))
    return () => undefined

  const minimumHeight =
    panel.minimumHeight ?? getWorkspacePanelDefinition('live-transcript').minHeightPx
  const maximumHeight = panel.maximumHeight ?? Number.MAX_SAFE_INTEGER
  const expandedHeight =
    height > SLIM_TRANSCRIPT_HEIGHT
      ? height
      : (readPanelCollapseMeta(panel).expandedHeight ?? DEFAULT_EXPANDED_PANEL_HEIGHT_PX)
  let fitted = false
  const fit = (): void => {
    if (resolvePanelGroup(panel) !== group || isWorkspacePanelCollapsed(panel)) return
    fitted = true
    // Keep the temporary constraint on the group only. It must not follow the tab.
    group?.api?.setConstraints?.({
      minimumHeight: SLIM_TRANSCRIPT_HEIGHT,
      maximumHeight: SLIM_TRANSCRIPT_HEIGHT
    })
    panel.api.setSize({ height: SLIM_TRANSCRIPT_HEIGHT })
  }
  fit()
  const observer = new MutationObserver(fit)
  if (group?.element)
    observer.observe(group.element, { attributes: true, attributeFilter: ['data-collapsed'] })
  const restore = (): void => {
    observer.disconnect()
    if (!fitted || !group || group.isDisposed || group.panels?.length === 0) return
    fitted = false
    const moved = resolvePanelGroup(panel) !== group
    if (
      group.element?.dataset.collapsed === 'true' ||
      (!moved && isWorkspacePanelCollapsed(panel))
    ) {
      if (!moved) writePanelCollapseMeta(panel, { expandedHeight })
      return
    }
    const min = groupMinimumHeight(group, moved ? 0 : minimumHeight)
    group.api?.setConstraints?.({
      minimumHeight: min,
      maximumHeight: moved ? Number.MAX_SAFE_INTEGER : maximumHeight
    })
    const resize = (height: number): void => {
      if (group.api?.setSize) group.api.setSize({ height })
      else if (!moved) panel.api.setSize({ height })
    }
    const target = Math.max(expandedHeight, min)
    resize(target)
    // The spaced theme deducts half a sash at a stack edge. Compensate for
    // the measured gutter once so repeated tab switches do not shrink the dock.
    const actual = group.api?.height
    if (actual && actual < target && target - actual <= 6) resize(target + (target - actual))
  }
  const move = panel.api.onDidGroupChange?.(restore)
  return () => {
    move?.dispose()
    restore()
  }
}

/** Apply settings-driven Live transcript collapse without remounting Dockview. */
export function applyLiveTranscriptVisibility(
  api: Pick<DockviewApi, 'getPanel'>,
  visible: boolean,
  options: { collapseToDefault?: boolean } = {}
): void {
  const live = api.getPanel('live-transcript')
  if (!live) return
  const typed = live as unknown as DockviewPanelWithGroup
  const group = resolvePanelGroup(typed)
  const def = getWorkspacePanelDefinition('live-transcript')
  if (!visible) {
    setPanelGroupConstraints(typed, { minimumHeight: 0, maximumHeight: 0 })
    group?.element?.setAttribute?.('data-collapsed', 'true')
    writePanelCollapseMeta(typed, { collapsed: true })
    live.api.setSize({ height: 0 })
    return
  }

  const liveMeta = readPanelCollapseMeta(typed)
  const liveHeight = resolvePanelGroupHeight(typed)
  if (
    options.collapseToDefault === false &&
    liveMeta.collapsed !== true &&
    (liveMeta.collapsed === false ||
      (typeof liveHeight === 'number' && liveHeight > COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX + 4))
  ) {
    setPanelGroupConstraints(typed, {
      minimumHeight: def.minHeightPx,
      maximumHeight: Number.MAX_SAFE_INTEGER
    })
    group?.element?.setAttribute?.('data-collapsed', 'false')
    writePanelCollapseMeta(typed, { collapsed: false })
    return
  }

  live.api.setConstraints({
    minimumHeight: def.minHeightPx,
    maximumHeight: Number.MAX_SAFE_INTEGER
  })
  if (def.defaultCollapsed) {
    group?.api?.setConstraints?.({
      minimumHeight: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX,
      maximumHeight: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX
    })
    group?.element?.setAttribute?.('data-collapsed', 'true')
    writePanelCollapseMeta(typed, { collapsed: true })
    live.api.setSize({ height: COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX })
  } else {
    group?.api?.setConstraints?.({
      minimumHeight: def.minHeightPx,
      maximumHeight: Number.MAX_SAFE_INTEGER
    })
    group?.element?.setAttribute?.('data-collapsed', 'false')
    writePanelCollapseMeta(typed, { collapsed: false })
  }
}

export function maximizeWorkspacePanel(panel: IDockviewPanel): void {
  if (!isWorkspacePanelId(panel.id)) return
  if (!getWorkspacePanelDefinition(panel.id).maximizable) return
  if (panel.api.isMaximized()) {
    panel.api.exitMaximized()
  } else {
    if (isWorkspacePanelCollapsed(panel)) {
      setWorkspacePanelCollapsed(panel, false)
    }
    panel.api.maximize()
  }
}

export function floatWorkspacePanel(api: DockviewApi, panel: IDockviewPanel): void {
  if (!isWorkspacePanelId(panel.id)) return
  if (!getWorkspacePanelDefinition(panel.id).floatable) return
  if (panel.api.location.type === 'floating') return
  api.addFloatingGroup(panel)
}

export type WorkspaceFocusController = {
  focusOrReveal: (id: WorkspacePanelId) => void
  getActivePanelId?: () => WorkspacePanelId | null
}

/**
 * Focus `editor-viewer` when a project opens, or defer via `pendingRef` if Dockview
 * is not ready yet during boot auto-open.
 */
export function requestEditorFocusOnProjectOpen(
  controller: WorkspaceFocusController | null,
  pendingRef: { current: boolean },
  onActivePanelChange?: (id: WorkspacePanelId | null) => void
): void {
  if (controller) {
    pendingRef.current = false
    controller.focusOrReveal('editor-viewer')
  } else {
    pendingRef.current = true
  }
  onActivePanelChange?.('editor-viewer')
}

/** Flush any deferred project-open `editor-viewer` focus request once Dockview mounts. */
export function flushPendingEditorFocusOnReady(
  controller: WorkspaceFocusController | null,
  pendingRef: { current: boolean },
  onActivePanelChange?: (id: WorkspacePanelId | null) => void
): void {
  if (controller && pendingRef.current) {
    pendingRef.current = false
    controller.focusOrReveal('editor-viewer')
    onActivePanelChange?.('editor-viewer')
    return
  }
  onActivePanelChange?.(controller?.getActivePanelId?.() ?? null)
}
