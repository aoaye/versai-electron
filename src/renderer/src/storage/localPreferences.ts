/** Declared localStorage accessors — no inline localStorage in stores or components. */

import type { FavoriteScriptureInfo } from '../../../shared/types'

const TIMER_PRESETS_KEY = 'versai_timer_presets'
const LEFT_PANEL_ORDER_KEY = 'versai-left-panel-order'
const QUICK_ACCESS_PREFIX = 'versai.quickAccess.'

export function readTimerPresetsLegacy(): number[] | null {
  try {
    const raw = localStorage.getItem(TIMER_PRESETS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as number[]) : null
  } catch {
    return null
  }
}

export function clearTimerPresetsLegacy(): void {
  try {
    localStorage.removeItem(TIMER_PRESETS_KEY)
  } catch {
    // ignore
  }
}

export function readLeftPanelOrderLegacy(): string[] | null {
  try {
    const raw = localStorage.getItem(LEFT_PANEL_ORDER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as string[]) : null
  } catch {
    return null
  }
}

export function clearLeftPanelOrderLegacy(): void {
  try {
    localStorage.removeItem(LEFT_PANEL_ORDER_KEY)
  } catch {
    // ignore
  }
}

export type QuickAccessSection = 'songs' | 'slides' | 'media'

function quickAccessKey(section: QuickAccessSection): string {
  return `${QUICK_ACCESS_PREFIX}${section}.collapsed`
}

export function readQuickAccessCollapsedLegacy(section: QuickAccessSection): boolean | null {
  try {
    const raw = localStorage.getItem(quickAccessKey(section))
    if (raw === null) return null
    return raw === '1'
  } catch {
    return null
  }
}

export function clearQuickAccessCollapsedLegacy(section: QuickAccessSection): void {
  try {
    localStorage.removeItem(quickAccessKey(section))
  } catch {
    // ignore
  }
}

export function scriptureRecentsKey(projectId: string): string {
  return `recents-scriptures-${projectId}`
}

export function readScriptureRecents(projectId: string): FavoriteScriptureInfo[] {
  try {
    const raw = localStorage.getItem(scriptureRecentsKey(projectId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as FavoriteScriptureInfo[]) : []
  } catch {
    return []
  }
}

export function writeScriptureRecents(projectId: string, recents: FavoriteScriptureInfo[]): void {
  try {
    localStorage.setItem(scriptureRecentsKey(projectId), JSON.stringify(recents))
  } catch {
    // ignore quota errors
  }
}

export function removeScriptureRecents(projectId: string): void {
  try {
    localStorage.removeItem(scriptureRecentsKey(projectId))
  } catch {
    // ignore
  }
}
