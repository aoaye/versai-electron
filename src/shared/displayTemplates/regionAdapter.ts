import { MIN_ELEMENT_SIZE, type HitTestTarget } from '../designCanvas'
import type { Transform } from '../slideDocuments/types'
import type { DisplayTemplateRegion } from './types'

/** Map a display region to a DesignCanvas Transform (no rotation). */
export function regionToTransform(region: DisplayTemplateRegion): Transform {
  return {
    x: region.x,
    y: region.y,
    w: region.w,
    h: region.h
  }
}

/** Patch geometry fields from a Transform commit (rotation ignored). */
export function transformToRegionPatch(
  transform: Transform
): Pick<DisplayTemplateRegion, 'x' | 'y' | 'w' | 'h'> {
  return {
    x: transform.x,
    y: transform.y,
    w: transform.w,
    h: transform.h
  }
}

/** Build hit-test targets for region canvas gestures. Hidden regions remain selectable. */
export function regionsToHitTargets(regions: readonly DisplayTemplateRegion[]): HitTestTarget[] {
  return regions.map((region) => ({
    id: region.id,
    x: region.x,
    y: region.y,
    w: region.w,
    h: region.h,
    zIndex: region.zIndex,
    locked: false
  }))
}

export interface RegionGeometryValidation {
  ok: boolean
  errors: string[]
}

/** Validate stored region geometry (percent frame). */
export function validateRegionGeometry(
  region: Pick<DisplayTemplateRegion, 'x' | 'y' | 'w' | 'h'>
): RegionGeometryValidation {
  const errors: string[] = []
  if (!Number.isFinite(region.x) || !Number.isFinite(region.y)) {
    errors.push('Position must be finite numbers')
  }
  if (!Number.isFinite(region.w) || !Number.isFinite(region.h)) {
    errors.push('Size must be finite numbers')
  }
  if (region.w < MIN_ELEMENT_SIZE) {
    errors.push(`Width must be at least ${MIN_ELEMENT_SIZE}`)
  }
  if (region.h < MIN_ELEMENT_SIZE) {
    errors.push(`Height must be at least ${MIN_ELEMENT_SIZE}`)
  }
  if (region.x < 0 || region.y < 0) {
    errors.push('Position cannot be negative')
  }
  if (region.x + region.w > 100 + 1e-6 || region.y + region.h > 100 + 1e-6) {
    errors.push('Region must fit within the 0–100% frame')
  }
  return { ok: errors.length === 0, errors }
}

export function transformsFromRegions(
  regions: readonly DisplayTemplateRegion[]
): Map<string, Transform> {
  const map = new Map<string, Transform>()
  for (const region of regions) {
    map.set(region.id, regionToTransform(region))
  }
  return map
}
