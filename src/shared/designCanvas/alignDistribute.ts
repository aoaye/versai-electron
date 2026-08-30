import type { AlignMode, DistributeAxis, Rect } from './types'

export interface AlignableItem {
  id: string
  x: number
  y: number
  w: number
  h: number
  locked?: boolean
}

function boundsOf(items: readonly AlignableItem[]): Rect | null {
  if (items.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const item of items) {
    minX = Math.min(minX, item.x)
    minY = Math.min(minY, item.y)
    maxX = Math.max(maxX, item.x + item.w)
    maxY = Math.max(maxY, item.y + item.h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

/** Align unlocked items to the selection AABB (or canvas when a single item). */
export function alignItems(
  items: readonly AlignableItem[],
  mode: AlignMode,
  canvas: Rect = { x: 0, y: 0, w: 100, h: 100 }
): AlignableItem[] {
  const movable = items.filter((item) => !item.locked)
  if (movable.length === 0) return items.map((item) => ({ ...item }))
  const reference = movable.length === 1 ? canvas : (boundsOf(movable) ?? canvas)
  return items.map((item) => {
    if (item.locked) return { ...item }
    switch (mode) {
      case 'left':
        return { ...item, x: reference.x }
      case 'center':
        return { ...item, x: reference.x + reference.w / 2 - item.w / 2 }
      case 'right':
        return { ...item, x: reference.x + reference.w - item.w }
      case 'top':
        return { ...item, y: reference.y }
      case 'middle':
        return { ...item, y: reference.y + reference.h / 2 - item.h / 2 }
      case 'bottom':
        return { ...item, y: reference.y + reference.h - item.h }
      default:
        return { ...item }
    }
  })
}

/** Evenly distribute unlocked items along an axis (needs ≥3). */
export function distributeItems(
  items: readonly AlignableItem[],
  axis: DistributeAxis
): AlignableItem[] {
  const movable = items.filter((item) => !item.locked)
  if (movable.length < 3) return items.map((item) => ({ ...item }))

  const sorted = [...movable].sort((a, b) =>
    axis === 'horizontal' ? a.x + a.w / 2 - (b.x + b.w / 2) : a.y + a.h / 2 - (b.y + b.h / 2)
  )
  const first = sorted[0]!
  const last = sorted[sorted.length - 1]!
  if (axis === 'horizontal') {
    const start = first.x + first.w / 2
    const end = last.x + last.w / 2
    const step = (end - start) / (sorted.length - 1)
    const nextById = new Map<string, AlignableItem>()
    sorted.forEach((item, index) => {
      const centre = start + step * index
      nextById.set(item.id, { ...item, x: centre - item.w / 2 })
    })
    return items.map((item) => nextById.get(item.id) ?? { ...item })
  }

  const start = first.y + first.h / 2
  const end = last.y + last.h / 2
  const step = (end - start) / (sorted.length - 1)
  const nextById = new Map<string, AlignableItem>()
  sorted.forEach((item, index) => {
    const centre = start + step * index
    nextById.set(item.id, { ...item, y: centre - item.h / 2 })
  })
  return items.map((item) => nextById.get(item.id) ?? { ...item })
}
