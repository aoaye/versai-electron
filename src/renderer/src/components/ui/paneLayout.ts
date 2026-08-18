import type { PanelImperativeHandle } from 'react-resizable-panels'
import { PANE_SIZE_MAX_PCT, PANE_SIZE_MIN_PCT } from '../../../../shared/panelStates'

export const COLLAPSED_SIZE_PCT = 1
export const PANE_SIZE_APPLY_EPSILON = 1

export function persistPaneSize(
  sizePct: number | undefined,
  onPaneChange?: (patch: { collapsed?: boolean; sizePct?: number }) => void
): void {
  if (!onPaneChange || sizePct == null || !Number.isFinite(sizePct)) return
  if (sizePct <= COLLAPSED_SIZE_PCT) {
    onPaneChange({ collapsed: true })
    return
  }
  onPaneChange({
    collapsed: false,
    sizePct: Math.max(PANE_SIZE_MIN_PCT, Math.min(PANE_SIZE_MAX_PCT, Math.round(sizePct)))
  })
}

export function shouldApplyPersistedSize(currentPct: number, targetPct: number): boolean {
  if (!Number.isFinite(currentPct) || !Number.isFinite(targetPct)) return false
  return Math.abs(currentPct - targetPct) >= PANE_SIZE_APPLY_EPSILON
}

export function syncPersistedPane(
  panel: PanelImperativeHandle | null,
  collapsed: boolean,
  sizePct: number
): void {
  if (!panel) return
  try {
    if (collapsed) {
      if (!panel.isCollapsed()) panel.collapse()
      return
    }
    if (panel.isCollapsed()) panel.expand()
    const currentPct = panel.getSize().asPercentage
    if (shouldApplyPersistedSize(currentPct, sizePct)) {
      panel.resize(`${sizePct}%`)
    }
  } catch {
    // The group is not registered until it has a layout box (jsdom / first paint).
  }
}

export function syncPersistedCollapse(
  panel: PanelImperativeHandle | null,
  collapsed: boolean
): void {
  if (!panel) return
  try {
    if (collapsed && !panel.isCollapsed()) panel.collapse()
    if (!collapsed && panel.isCollapsed()) panel.expand()
  } catch {
    // The group is not registered until it has a layout box (jsdom / first paint).
  }
}
