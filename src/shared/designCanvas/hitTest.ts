import { normalizeRotation } from './CanvasTransform'
import type { HitTestTarget, Point, Rect } from './types'

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

/** Axis-aligned bounding box of a possibly rotated document rect. */
export function rotatedAabb(rect: Rect, rotationDegrees = 0): Rect {
  const rotation = normalizeRotation(rotationDegrees)
  if (rotation === 0) return { ...rect }
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const rad = toRadians(rotation)
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h }
  ]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const corner of corners) {
    const dx = corner.x - cx
    const dy = corner.y - cy
    const rx = cx + dx * cos - dy * sin
    const ry = cy + dx * sin + dy * cos
    minX = Math.min(minX, rx)
    minY = Math.min(minY, ry)
    maxX = Math.max(maxX, rx)
    maxY = Math.max(maxY, ry)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

function pointInRotatedRect(point: Point, rect: Rect, rotationDegrees = 0): boolean {
  const rotation = normalizeRotation(rotationDegrees)
  if (rotation === 0) {
    return (
      point.x >= rect.x &&
      point.x <= rect.x + rect.w &&
      point.y >= rect.y &&
      point.y <= rect.y + rect.h
    )
  }
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const rad = toRadians(-rotation)
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const dx = point.x - cx
  const dy = point.y - cy
  const localX = dx * cos - dy * sin + cx
  const localY = dx * sin + dy * cos + cy
  return (
    localX >= rect.x && localX <= rect.x + rect.w && localY >= rect.y && localY <= rect.y + rect.h
  )
}

/**
 * Returns the topmost (highest zIndex) unlocked target under the point,
 * or null when nothing hits. Locked targets are skipped unless `includeLocked`.
 */
export function hitTestElement(
  point: Point,
  targets: readonly HitTestTarget[],
  options: { includeLocked?: boolean } = {}
): HitTestTarget | null {
  const ordered = [...targets].sort((a, b) => b.zIndex - a.zIndex)
  for (const target of ordered) {
    if (target.locked && !options.includeLocked) continue
    if (pointInRotatedRect(point, target, target.rotation)) return target
  }
  return null
}

/** Ids whose rotated AABB intersects the marquee (document %). */
export function hitTestMarquee(
  marquee: Rect,
  targets: readonly HitTestTarget[],
  options: { includeLocked?: boolean } = {}
): string[] {
  const left = Math.min(marquee.x, marquee.x + marquee.w)
  const top = Math.min(marquee.y, marquee.y + marquee.h)
  const right = Math.max(marquee.x, marquee.x + marquee.w)
  const bottom = Math.max(marquee.y, marquee.y + marquee.h)
  const selected: string[] = []
  for (const target of targets) {
    if (target.locked && !options.includeLocked) continue
    const box = rotatedAabb(target, target.rotation)
    const intersects =
      box.x < right && box.x + box.w > left && box.y < bottom && box.y + box.h > top
    if (intersects) selected.push(target.id)
  }
  return selected
}

export function selectionBounds(targets: readonly HitTestTarget[]): Rect | null {
  if (targets.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const target of targets) {
    const box = rotatedAabb(target, target.rotation)
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.w)
    maxY = Math.max(maxY, box.y + box.h)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
