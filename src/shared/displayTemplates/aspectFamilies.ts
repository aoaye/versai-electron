import type { DisplayAspectFamily, DisplayAspectTarget } from './types'

/** Canonical reference sizes for named families (design/preview, not physical display caps). */
export const ASPECT_FAMILY_DIMENSIONS: Record<
  Exclude<DisplayAspectFamily, 'custom'>,
  { width: number; height: number }
> = {
  '16:9': { width: 1920, height: 1080 },
  '16:10': { width: 1920, height: 1200 },
  '4:3': { width: 1600, height: 1200 },
  portrait: { width: 1080, height: 1920 },
  ultrawide: { width: 2560, height: 1080 }
}

export const DISPLAY_ASPECT_FAMILIES: DisplayAspectFamily[] = [
  '16:9',
  '16:10',
  '4:3',
  'portrait',
  'ultrawide',
  'custom'
]

const RATIO_EPS = 0.02
const CUSTOM_SIZE_EPS = 1

export function aspectRatio(width: number, height: number): number {
  const h = height > 0 ? height : 1
  return width / h
}

export function targetDimensions(target: DisplayAspectTarget): { width: number; height: number } {
  if (target.family === 'custom') {
    return {
      width: Math.max(1, target.width ?? 1920),
      height: Math.max(1, target.height ?? 1080)
    }
  }
  return ASPECT_FAMILY_DIMENSIONS[target.family]
}

export function classifyAspectFamily(width: number, height: number): DisplayAspectFamily {
  const ratio = aspectRatio(width, height)
  const named = DISPLAY_ASPECT_FAMILIES.filter((f): f is Exclude<DisplayAspectFamily, 'custom'> => {
    return f !== 'custom'
  })
  let best: Exclude<DisplayAspectFamily, 'custom'> = '16:9'
  let bestDelta = Number.POSITIVE_INFINITY
  for (const family of named) {
    const dims = ASPECT_FAMILY_DIMENSIONS[family]
    const delta = Math.abs(ratio - aspectRatio(dims.width, dims.height))
    if (delta < bestDelta) {
      bestDelta = delta
      best = family
    }
  }
  if (bestDelta <= RATIO_EPS) return best
  return 'custom'
}

export function aspectTargetFromDimensions(width: number, height: number): DisplayAspectTarget {
  const family = classifyAspectFamily(width, height)
  if (family === 'custom') {
    return { family: 'custom', width: Math.round(width), height: Math.round(height) }
  }
  return { family }
}

export function aspectTargetsEqual(a: DisplayAspectTarget, b: DisplayAspectTarget): boolean {
  if (a.family !== b.family) return false
  if (a.family !== 'custom') return true
  const aw = a.width ?? 0
  const ah = a.height ?? 0
  const bw = b.width ?? 0
  const bh = b.height ?? 0
  return Math.abs(aw - bw) <= CUSTOM_SIZE_EPS && Math.abs(ah - bh) <= CUSTOM_SIZE_EPS
}

/** True when width/height match a target's aspect (named family by ratio, custom by size). */
export function dimensionsMatchTarget(
  width: number,
  height: number,
  target: DisplayAspectTarget
): boolean {
  if (target.family === 'custom') {
    const dims = targetDimensions(target)
    return (
      Math.abs(width - dims.width) <= CUSTOM_SIZE_EPS &&
      Math.abs(height - dims.height) <= CUSTOM_SIZE_EPS
    )
  }
  const dims = ASPECT_FAMILY_DIMENSIONS[target.family]
  return Math.abs(aspectRatio(width, height) - aspectRatio(dims.width, dims.height)) <= RATIO_EPS
}

export function aspectTargetLabel(target: DisplayAspectTarget): string {
  if (target.family === 'custom') {
    const dims = targetDimensions(target)
    return `Custom ${dims.width}×${dims.height}`
  }
  return target.family
}
