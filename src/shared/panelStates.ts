import type { PanelStates } from './types'

export const DEFAULT_PANEL_STATES: PanelStates = {
  left: { collapsed: false, sizePct: 26 },
  right: { collapsed: false, sizePct: 24 },
  bottom: { collapsed: false, sizePct: 30 }
}

export const PANE_SIZE_MIN_PCT = 10
export const PANE_SIZE_MAX_PCT = 60

type LegacyPanelStates = {
  leftCollapsed?: boolean
  topCenterCollapsed?: boolean
  bottomCollapsed?: boolean
}

function clampPaneSize(sizePct: number, fallback: number): number {
  if (!Number.isFinite(sizePct)) return fallback
  return Math.max(PANE_SIZE_MIN_PCT, Math.min(PANE_SIZE_MAX_PCT, sizePct))
}

export function normalizePanelStates(input: unknown): PanelStates {
  const next = input as Partial<PanelStates> | LegacyPanelStates | undefined

  if (next && typeof next === 'object' && 'left' in next && 'right' in next && 'bottom' in next) {
    const typed = next as Partial<PanelStates>
    return {
      left: {
        collapsed: typed.left?.collapsed ?? DEFAULT_PANEL_STATES.left.collapsed,
        sizePct: clampPaneSize(typed.left?.sizePct ?? NaN, DEFAULT_PANEL_STATES.left.sizePct)
      },
      right: {
        collapsed: typed.right?.collapsed ?? DEFAULT_PANEL_STATES.right.collapsed,
        sizePct: clampPaneSize(typed.right?.sizePct ?? NaN, DEFAULT_PANEL_STATES.right.sizePct)
      },
      bottom: {
        collapsed: typed.bottom?.collapsed ?? DEFAULT_PANEL_STATES.bottom.collapsed,
        sizePct: clampPaneSize(typed.bottom?.sizePct ?? NaN, DEFAULT_PANEL_STATES.bottom.sizePct)
      }
    }
  }

  const legacy = next as LegacyPanelStates | undefined
  return {
    left: {
      ...DEFAULT_PANEL_STATES.left,
      collapsed: legacy?.leftCollapsed ?? DEFAULT_PANEL_STATES.left.collapsed
    },
    right: {
      ...DEFAULT_PANEL_STATES.right,
      collapsed: legacy?.topCenterCollapsed ?? DEFAULT_PANEL_STATES.right.collapsed
    },
    bottom: {
      ...DEFAULT_PANEL_STATES.bottom,
      collapsed: legacy?.bottomCollapsed ?? DEFAULT_PANEL_STATES.bottom.collapsed
    }
  }
}

export function mergePanelStates(
  current: PanelStates,
  patch: Partial<Record<keyof PanelStates, Partial<PanelStates[keyof PanelStates]>>>
): PanelStates {
  return normalizePanelStates({
    left: { ...current.left, ...patch.left },
    right: { ...current.right, ...patch.right },
    bottom: { ...current.bottom, ...patch.bottom }
  })
}

export function panelStatesEqual(a: PanelStates, b: PanelStates): boolean {
  return (
    a.left.collapsed === b.left.collapsed &&
    a.left.sizePct === b.left.sizePct &&
    a.right.collapsed === b.right.collapsed &&
    a.right.sizePct === b.right.sizePct &&
    a.bottom.collapsed === b.bottom.collapsed &&
    a.bottom.sizePct === b.bottom.sizePct
  )
}
