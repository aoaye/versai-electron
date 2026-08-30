import type { Transform } from '../slideDocuments/types'
import { normalizeRotation } from './CanvasTransform'
import type { Rect, ResizeHandle } from './types'

export const MIN_ELEMENT_SIZE = 1

export function transformRotation(transform: Transform): number {
  return normalizeRotation(transform.rotation)
}

export function withRotation(transform: Transform, rotation: number): Transform {
  const normalized = normalizeRotation(rotation)
  if (normalized === 0) {
    if (transform.rotation === undefined) return { ...transform }
    return {
      x: transform.x,
      y: transform.y,
      w: transform.w,
      h: transform.h
    }
  }
  return { ...transform, rotation: normalized }
}

export function transformToRect(transform: Transform): Rect {
  return { x: transform.x, y: transform.y, w: transform.w, h: transform.h }
}

export function rectToTransform(rect: Rect, rotation?: number): Transform {
  return withRotation({ x: rect.x, y: rect.y, w: rect.w, h: rect.h }, rotation ?? 0)
}

function clampSize(value: number): number {
  return Math.max(MIN_ELEMENT_SIZE, value)
}

function rotateVec(x: number, y: number, degrees: number): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

/**
 * Resize from a handle in the element's local (unrotated) frame so rotated overlays
 * track the handle the operator is dragging.
 */
export function resizeTransform(
  start: Transform,
  handle: ResizeHandle,
  pointerDoc: { x: number; y: number },
  options: { lockAspect?: boolean; clampToCanvas?: boolean } = {}
): Transform {
  const rotation = transformRotation(start)
  const cx = start.x + start.w / 2
  const cy = start.y + start.h / 2
  const localPointer = rotateVec(pointerDoc.x - cx, pointerDoc.y - cy, -rotation)

  let left = -start.w / 2
  let right = start.w / 2
  let top = -start.h / 2
  let bottom = start.h / 2
  const aspect = start.w / Math.max(start.h, 1e-6)

  switch (handle) {
    case 'e':
      right = Math.max(left + MIN_ELEMENT_SIZE, localPointer.x)
      break
    case 'w':
      left = Math.min(right - MIN_ELEMENT_SIZE, localPointer.x)
      break
    case 's':
      bottom = Math.max(top + MIN_ELEMENT_SIZE, localPointer.y)
      break
    case 'n':
      top = Math.min(bottom - MIN_ELEMENT_SIZE, localPointer.y)
      break
    case 'se':
      right = Math.max(left + MIN_ELEMENT_SIZE, localPointer.x)
      bottom = Math.max(top + MIN_ELEMENT_SIZE, localPointer.y)
      break
    case 'sw':
      left = Math.min(right - MIN_ELEMENT_SIZE, localPointer.x)
      bottom = Math.max(top + MIN_ELEMENT_SIZE, localPointer.y)
      break
    case 'ne':
      right = Math.max(left + MIN_ELEMENT_SIZE, localPointer.x)
      top = Math.min(bottom - MIN_ELEMENT_SIZE, localPointer.y)
      break
    case 'nw':
      left = Math.min(right - MIN_ELEMENT_SIZE, localPointer.x)
      top = Math.min(bottom - MIN_ELEMENT_SIZE, localPointer.y)
      break
    default:
      break
  }

  if (options.lockAspect) {
    let nextW = right - left
    let nextH = bottom - top
    if (handle === 'e' || handle === 'w') {
      nextH = clampSize(nextW / aspect)
      const midY = (top + bottom) / 2
      top = midY - nextH / 2
      bottom = midY + nextH / 2
    } else if (handle === 'n' || handle === 's') {
      nextW = clampSize(nextH * aspect)
      const midX = (left + right) / 2
      left = midX - nextW / 2
      right = midX + nextW / 2
    } else {
      // Corners: drive height from width to keep aspect.
      nextW = clampSize(nextW)
      nextH = clampSize(nextW / aspect)
      if (handle.includes('w')) left = right - nextW
      else right = left + nextW
      if (handle.includes('n')) top = bottom - nextH
      else bottom = top + nextH
    }
  }

  let w = clampSize(right - left)
  let h = clampSize(bottom - top)
  const localCenterX = (left + right) / 2
  const localCenterY = (top + bottom) / 2
  const worldOffset = rotateVec(localCenterX, localCenterY, rotation)
  let x = cx + worldOffset.x - w / 2
  let y = cy + worldOffset.y - h / 2

  if (options.clampToCanvas) {
    x = Math.min(Math.max(0, x), 100 - MIN_ELEMENT_SIZE)
    y = Math.min(Math.max(0, y), 100 - MIN_ELEMENT_SIZE)
    w = Math.min(w, 100 - x)
    h = Math.min(h, 100 - y)
  }

  return withRotation({ x, y, w: clampSize(w), h: clampSize(h) }, rotation)
}

/** Angle in degrees from element centre to a document point. */
export function rotationFromPointer(
  transform: Transform,
  pointerDoc: { x: number; y: number }
): number {
  const cx = transform.x + transform.w / 2
  const cy = transform.y + transform.h / 2
  const radians = Math.atan2(pointerDoc.y - cy, pointerDoc.x - cx)
  return normalizeRotation((radians * 180) / Math.PI)
}

/** Apply pointer rotation as a delta from the gesture-start bearing (no absolute jump). */
export function applyRotationDelta(
  start: Transform,
  startPointerAngle: number,
  pointerDoc: { x: number; y: number }
): Transform {
  const currentAngle = rotationFromPointer(start, pointerDoc)
  return withRotation(start, transformRotation(start) + (currentAngle - startPointerAngle))
}

export function moveTransforms(
  starts: ReadonlyMap<string, Transform>,
  deltaX: number,
  deltaY: number
): Map<string, Transform> {
  const next = new Map<string, Transform>()
  for (const [id, transform] of starts) {
    next.set(id, {
      ...transform,
      x: transform.x + deltaX,
      y: transform.y + deltaY
    })
  }
  return next
}

export function transformsEqual(a: Transform, b: Transform, epsilon = 1e-6): boolean {
  return (
    Math.abs(a.x - b.x) <= epsilon &&
    Math.abs(a.y - b.y) <= epsilon &&
    Math.abs(a.w - b.w) <= epsilon &&
    Math.abs(a.h - b.h) <= epsilon &&
    Math.abs(transformRotation(a) - transformRotation(b)) <= epsilon
  )
}
