import type { LeftPanelId } from './types'

export const LEFT_PANEL_IDS: readonly LeftPanelId[] = [
  'service-flow',
  'library-browser',
  'live-transcript'
]

export const DEFAULT_LEFT_PANEL_ORDER: LeftPanelId[] = [
  'service-flow',
  'library-browser',
  'live-transcript'
]

export const DEFAULT_LEFT_PANEL_COLLAPSED: Record<LeftPanelId, boolean> = {
  'service-flow': false,
  'library-browser': false,
  'live-transcript': true
}

export const LEFT_PANEL_LABELS: Record<LeftPanelId, string> = {
  'service-flow': 'Agenda',
  'library-browser': 'Library',
  'live-transcript': 'Live transcript'
}

export function isLeftPanelId(value: string): value is LeftPanelId {
  return (LEFT_PANEL_IDS as readonly string[]).includes(value)
}

export function normalizeLeftPanelOrder(input: unknown): LeftPanelId[] {
  const seen = new Set<LeftPanelId>()
  const next: LeftPanelId[] = []
  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === 'string' && isLeftPanelId(item) && !seen.has(item)) {
        seen.add(item)
        next.push(item)
      }
    }
  }
  for (const id of DEFAULT_LEFT_PANEL_ORDER) {
    if (!seen.has(id)) next.push(id)
  }
  return next
}

export function normalizeLeftPanelCollapsed(input: unknown): Record<LeftPanelId, boolean> {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  return {
    'service-flow':
      typeof src['service-flow'] === 'boolean'
        ? src['service-flow']
        : DEFAULT_LEFT_PANEL_COLLAPSED['service-flow'],
    'library-browser':
      typeof src['library-browser'] === 'boolean'
        ? src['library-browser']
        : DEFAULT_LEFT_PANEL_COLLAPSED['library-browser'],
    'live-transcript':
      typeof src['live-transcript'] === 'boolean'
        ? src['live-transcript']
        : DEFAULT_LEFT_PANEL_COLLAPSED['live-transcript']
  }
}

export function visibleLeftPanelOrder(
  order: readonly LeftPanelId[],
  liveTranscriptVisible: boolean
): LeftPanelId[] {
  if (liveTranscriptVisible) return [...order]
  return order.filter((id) => id !== 'live-transcript')
}

/** Rebuild a full order after dragging only the currently visible panes. */
export function applyVisibleLeftPanelReorder(
  fullOrder: readonly LeftPanelId[],
  visibleNew: readonly string[]
): LeftPanelId[] {
  const visible = visibleNew.filter(isLeftPanelId)
  const visibleSet = new Set(visible)
  const queue = [...visible]
  const next: LeftPanelId[] = []
  for (const id of normalizeLeftPanelOrder(fullOrder)) {
    if (!visibleSet.has(id)) {
      next.push(id)
      continue
    }
    const shifted = queue.shift()
    if (shifted) next.push(shifted)
  }
  for (const id of queue) {
    if (!next.includes(id)) next.push(id)
  }
  return normalizeLeftPanelOrder(next)
}
