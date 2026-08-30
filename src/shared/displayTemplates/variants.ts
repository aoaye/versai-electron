import {
  aspectTargetFromDimensions,
  aspectTargetsEqual,
  dimensionsMatchTarget,
  targetDimensions
} from './aspectFamilies'
import { cloneJson } from './clone'
import type {
  DisplayAspectTarget,
  DisplayTemplate,
  DisplayTemplateRegion,
  DisplayTemplateRegionOverride,
  DisplayTemplateVariant,
  TemplateDiagnostic,
  VariantResolutionKind
} from './types'

export interface ResolveVariantResult {
  kind: VariantResolutionKind
  /** Fully materialized template (variants array cleared; geometry is concrete). */
  template: DisplayTemplate
  variantId: string | null
  target: DisplayAspectTarget
  /** Fit mode applied when no exact/inherited match. */
  fitMode: 'none' | 'scale' | 'letterbox' | 'crop'
  diagnostics: TemplateDiagnostic[]
}

function mergeRegion(
  base: DisplayTemplateRegion,
  override: DisplayTemplateRegionOverride | undefined
): DisplayTemplateRegion {
  if (!override) return cloneJson(base)
  const next: DisplayTemplateRegion = { ...cloneJson(base) }
  for (const key of Object.keys(override) as (keyof DisplayTemplateRegionOverride)[]) {
    if (key === 'id') continue
    const value = override[key]
    if (value === undefined) continue
    if (key === 'padding' || key === 'textStyle' || key === 'boxStyle') {
      // Deep-merge style/edge objects so sparse patches do not wipe siblings.
      Object.assign(next, {
        [key]: {
          ...(base[key] as object),
          ...(value as object)
        }
      })
    } else {
      Object.assign(next, { [key]: value })
    }
  }
  return next
}

/**
 * Keys on a region override that differ from the base (explicit overrides).
 * Used by the editor for override indicators.
 */
export function overriddenRegionKeys(
  base: DisplayTemplateRegion,
  override: DisplayTemplateRegionOverride | undefined
): (keyof Omit<DisplayTemplateRegion, 'id'>)[] {
  if (!override) return []
  const keys: (keyof Omit<DisplayTemplateRegion, 'id'>)[] = []
  const candidates = Object.keys(override).filter((k) => k !== 'id') as (keyof Omit<
    DisplayTemplateRegion,
    'id'
  >)[]
  for (const key of candidates) {
    const value = override[key]
    if (value === undefined) continue
    if (key === 'padding' || key === 'textStyle' || key === 'boxStyle') {
      const baseObj = base[key] as Record<string, unknown>
      const overObj = value as Record<string, unknown>
      const changed = Object.keys(overObj).some((sub) => overObj[sub] !== baseObj[sub])
      if (changed) keys.push(key)
    } else if (JSON.stringify(value) !== JSON.stringify(base[key])) {
      keys.push(key)
    }
  }
  return keys
}

/**
 * Materialize a sparse variant onto the base template.
 * Base property changes flow through; explicit overrides win.
 */
export function materializeVariant(
  base: DisplayTemplate,
  variant: DisplayTemplateVariant | null | undefined
): DisplayTemplate {
  if (!variant) {
    const copy = cloneJson(base)
    delete copy.variants
    return copy
  }

  const overrideById = new Map(
    (variant.regionOverrides ?? []).map((override) => [override.id, override])
  )
  const regions = base.regions.map((region) => mergeRegion(region, overrideById.get(region.id)))

  // Variants cannot introduce new region ids; unknown overrides are ignored with no throw.
  const dims = targetDimensions(variant.target)
  const copy: DisplayTemplate = {
    ...cloneJson(base),
    referenceWidth: variant.referenceWidth ?? dims.width,
    referenceHeight: variant.referenceHeight ?? dims.height,
    safeArea: variant.safeArea ? { ...variant.safeArea } : cloneJson(base.safeArea),
    aspectPolicy: variant.aspectPolicy ?? base.aspectPolicy,
    background: variant.background ? cloneJson(variant.background) : cloneJson(base.background),
    splitRules: variant.splitRules ? { ...variant.splitRules } : { ...base.splitRules },
    regions
  }
  delete copy.variants
  return copy
}

export function findVariantForTarget(
  template: DisplayTemplate,
  target: DisplayAspectTarget
): DisplayTemplateVariant | undefined {
  return (template.variants ?? []).find((variant) => aspectTargetsEqual(variant.target, target))
}

export function baseAspectTarget(template: DisplayTemplate): DisplayAspectTarget {
  return aspectTargetFromDimensions(template.referenceWidth, template.referenceHeight)
}

/**
 * Resolve which concrete template + fit mode apply for an output shape.
 * Layered after resolveDisplayTemplate (VRS-159).
 */
export function resolveVariant(args: {
  template: DisplayTemplate
  /** Output pixel size (or declared canvas). */
  outputWidth: number
  outputHeight: number
  /** Optional declared target; wins over inferred family when present. */
  declaredTarget?: DisplayAspectTarget
}): ResolveVariantResult {
  const diagnostics: TemplateDiagnostic[] = []
  const width = Math.max(1, args.outputWidth)
  const height = Math.max(1, args.outputHeight)
  const target = args.declaredTarget ?? aspectTargetFromDimensions(width, height)

  const exactVariant = findVariantForTarget(args.template, target)
  if (exactVariant) {
    return {
      kind: 'exact',
      template: materializeVariant(args.template, exactVariant),
      variantId: exactVariant.id,
      target,
      fitMode: 'none',
      diagnostics
    }
  }

  const baseTarget = baseAspectTarget(args.template)
  // Inheritance requires actual output pixels to match the base aspect.
  // Declared family-name equality alone must not skip scale/letterbox/crop/
  // variant-required when W×H differ (e.g. declared 16:9 with portrait pixels).
  const matchesBase = dimensionsMatchTarget(width, height, baseTarget)

  if (matchesBase) {
    return {
      kind: 'inherited',
      template: materializeVariant(args.template, null),
      variantId: null,
      target: baseTarget,
      fitMode: 'none',
      diagnostics
    }
  }

  const policy = args.template.aspectPolicy
  if (policy === 'variant-required') {
    diagnostics.push({
      code: 'variant_required_missing',
      message: `No aspect variant for ${target.family}; falling back to base template (${baseTarget.family}). Assign or author a variant before service.`,
      severity: 'warning'
    })
    return {
      kind: 'variant-required-fallback',
      template: materializeVariant(args.template, null),
      variantId: null,
      target,
      fitMode: 'scale',
      diagnostics
    }
  }

  if (policy === 'letterbox' || policy === 'crop' || policy === 'scale') {
    return {
      kind: policy,
      template: materializeVariant(args.template, null),
      variantId: null,
      target,
      fitMode: policy,
      diagnostics
    }
  }

  // Exhaustive fallback — treat unknown policy as scale.
  return {
    kind: 'scale',
    template: materializeVariant(args.template, null),
    variantId: null,
    target,
    fitMode: 'scale',
    diagnostics
  }
}

/** Ensure a sparse variant slot exists for an aspect target (editor helper). */
export function ensureVariantForTarget(
  template: DisplayTemplate,
  target: DisplayAspectTarget,
  seed = `variant:${target.family}:${Date.now()}`
): { template: DisplayTemplate; variantId: string } {
  const existing = findVariantForTarget(template, target)
  if (existing) {
    return { template, variantId: existing.id }
  }
  const dims = targetDimensions(target)
  const variant: DisplayTemplateVariant = {
    id: seed,
    name: target.family === 'custom' ? `Custom ${dims.width}×${dims.height}` : target.family,
    target: cloneJson(target),
    regionOverrides: []
  }
  return {
    template: {
      ...template,
      variants: [...(template.variants ?? []), variant],
      revision: template.revision + 1
    },
    variantId: variant.id
  }
}

/**
 * Patch a region on the base, or as a sparse override on a variant.
 * When `variantId` is null, patches the base template.
 */
export function patchRegionForAspect(
  template: DisplayTemplate,
  variantId: string | null,
  regionId: string,
  fields: Partial<Omit<DisplayTemplateRegion, 'id'>>
): DisplayTemplate {
  if (!variantId) {
    const regions = template.regions.map((region) =>
      region.id === regionId ? { ...region, ...cloneJson(fields) } : region
    )
    return { ...template, regions, revision: template.revision + 1 }
  }

  const variants = (template.variants ?? []).map((variant) => {
    if (variant.id !== variantId) return variant
    const overrides = [...(variant.regionOverrides ?? [])]
    const index = overrides.findIndex((entry) => entry.id === regionId)
    if (index >= 0) {
      overrides[index] = { ...overrides[index]!, ...cloneJson(fields), id: regionId }
    } else {
      overrides.push({ id: regionId, ...cloneJson(fields) })
    }
    return { ...variant, regionOverrides: overrides }
  })
  return { ...template, variants, revision: template.revision + 1 }
}

/** Clear sparse override keys so the region re-inherits from base. */
export function clearRegionOverride(
  template: DisplayTemplate,
  variantId: string,
  regionId: string,
  keys?: (keyof Omit<DisplayTemplateRegion, 'id'>)[]
): DisplayTemplate {
  const variants = (template.variants ?? []).map((variant) => {
    if (variant.id !== variantId) return variant
    const overrides = [...(variant.regionOverrides ?? [])]
    const index = overrides.findIndex((entry) => entry.id === regionId)
    if (index < 0) return variant
    if (!keys || keys.length === 0) {
      overrides.splice(index, 1)
    } else {
      const current = { ...overrides[index]! }
      for (const key of keys) {
        delete current[key]
      }
      const remaining = Object.keys(current).filter((k) => k !== 'id')
      if (remaining.length === 0) overrides.splice(index, 1)
      else overrides[index] = current
    }
    return { ...variant, regionOverrides: overrides }
  })
  return { ...template, variants, revision: template.revision + 1 }
}
