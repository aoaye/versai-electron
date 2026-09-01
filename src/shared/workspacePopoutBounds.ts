/**
 * Display-independent workspace pop-out bounds (VRS-195).
 */

import type { DisplayInfo } from './types'

export type WorkspacePopoutBounds = {
  x: number
  y: number
  width: number
  height: number
}

export type WorkspacePopoutRelativeBounds = {
  /** 0–1 fraction of work area origin.x */
  x: number
  /** 0–1 fraction of work area origin.y */
  y: number
  width: number
  height: number
}

export type WorkspacePopoutPersistedMeta = {
  groupId: string
  displayId?: number
  relativeBounds?: WorkspacePopoutRelativeBounds
  position?: WorkspacePopoutBounds
}

export const WORKSPACE_POPOUT_MIN_WIDTH = 320
export const WORKSPACE_POPOUT_MIN_HEIGHT = 240

export type DisplayBoundsLike = Pick<DisplayInfo, 'id' | 'bounds'>

function finite(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n)
}

export function toRelativeBounds(
  bounds: WorkspacePopoutBounds,
  workArea: { x: number; y: number; width: number; height: number }
): WorkspacePopoutRelativeBounds {
  const w = Math.max(1, workArea.width)
  const h = Math.max(1, workArea.height)
  return {
    x: (bounds.x - workArea.x) / w,
    y: (bounds.y - workArea.y) / h,
    width: bounds.width / w,
    height: bounds.height / h
  }
}

export function fromRelativeBounds(
  relative: WorkspacePopoutRelativeBounds,
  workArea: { x: number; y: number; width: number; height: number }
): WorkspacePopoutBounds {
  return {
    x: workArea.x + relative.x * workArea.width,
    y: workArea.y + relative.y * workArea.height,
    width: relative.width * workArea.width,
    height: relative.height * workArea.height
  }
}

export function resolveDisplayForPopout(
  displays: DisplayBoundsLike[],
  displayId: number | undefined,
  point?: { x: number; y: number }
): DisplayBoundsLike {
  if (displayId !== undefined) {
    const match = displays.find((d) => d.id === displayId)
    if (match) return match
  }
  if (point) {
    for (const d of displays) {
      const b = d.bounds
      if (point.x >= b.x && point.x < b.x + b.width && point.y >= b.y && point.y < b.y + b.height) {
        return d
      }
    }
  }
  const primary = displays.find((d) => (d as DisplayInfo).isPrimary)
  return primary ?? displays[0]
}

/** Clamp absolute bounds to a display work area with minimum size. */
export function clampWorkspacePopoutBounds(
  bounds: WorkspacePopoutBounds,
  workArea: { x: number; y: number; width: number; height: number },
  minWidth: number = WORKSPACE_POPOUT_MIN_WIDTH,
  minHeight: number = WORKSPACE_POPOUT_MIN_HEIGHT
): WorkspacePopoutBounds {
  const width = Math.min(Math.max(minWidth, bounds.width), workArea.width)
  const height = Math.min(Math.max(minHeight, bounds.height), workArea.height)
  const maxX = workArea.x + workArea.width - width
  const maxY = workArea.y + workArea.height - height
  const x = Math.min(Math.max(workArea.x, bounds.x), maxX)
  const y = Math.min(Math.max(workArea.y, bounds.y), maxY)
  return { x, y, width, height }
}

export function recoverWorkspacePopoutBounds(input: {
  displays: DisplayBoundsLike[]
  displayId?: number
  relativeBounds?: WorkspacePopoutRelativeBounds
  position?: Partial<WorkspacePopoutBounds>
}): { bounds: WorkspacePopoutBounds; displayId: number; usedFallback: boolean } {
  const anchor = input.position ?? { x: 0, y: 0, width: 800, height: 600 }
  const point = finite(anchor.x) && finite(anchor.y) ? { x: anchor.x, y: anchor.y } : undefined
  const display = resolveDisplayForPopout(input.displays, input.displayId, point)
  const workArea = display.bounds
  let usedFallback = false

  let bounds: WorkspacePopoutBounds
  if (input.relativeBounds) {
    bounds = fromRelativeBounds(input.relativeBounds, workArea)
  } else if (
    finite(anchor.x) &&
    finite(anchor.y) &&
    finite(anchor.width) &&
    finite(anchor.height)
  ) {
    bounds = {
      x: anchor.x,
      y: anchor.y,
      width: anchor.width,
      height: anchor.height
    }
  } else {
    usedFallback = true
    bounds = {
      x: workArea.x + Math.max(0, Math.floor((workArea.width - 960) / 2)),
      y: workArea.y + Math.max(0, Math.floor((workArea.height - 640) / 2)),
      width: Math.min(960, workArea.width),
      height: Math.min(640, workArea.height)
    }
  }

  return {
    bounds: clampWorkspacePopoutBounds(bounds, workArea),
    displayId: display.id,
    usedFallback
  }
}

export function normalizePopoutsMeta(input: unknown): WorkspacePopoutPersistedMeta[] | undefined {
  if (!Array.isArray(input)) return undefined
  const out: WorkspacePopoutPersistedMeta[] = []
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Partial<WorkspacePopoutPersistedMeta>
    if (typeof e.groupId !== 'string' || e.groupId.length === 0) continue
    const meta: WorkspacePopoutPersistedMeta = { groupId: e.groupId }
    if (typeof e.displayId === 'number' && Number.isFinite(e.displayId)) {
      meta.displayId = e.displayId
    }
    if (e.relativeBounds && typeof e.relativeBounds === 'object') {
      const r = e.relativeBounds as Partial<WorkspacePopoutRelativeBounds>
      if ([r.x, r.y, r.width, r.height].every(finite)) {
        meta.relativeBounds = { x: r.x!, y: r.y!, width: r.width!, height: r.height! }
      }
    }
    if (e.position && typeof e.position === 'object') {
      const p = e.position as Partial<WorkspacePopoutBounds>
      if ([p.x, p.y, p.width, p.height].every(finite)) {
        meta.position = { x: p.x!, y: p.y!, width: p.width!, height: p.height! }
      }
    }
    out.push(meta)
  }
  return out.length > 0 ? out : undefined
}
