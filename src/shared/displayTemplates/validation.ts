import { aspectTargetLabel, targetDimensions } from './aspectFamilies'
import { resolveAvailableBox } from './availableBox'
import { resolveSharedPageCounts, resolvePaginationAuthority } from './paginationAuthority'
import { resolveVariant } from './variants'
import type {
  DisplayOutputId,
  DisplayTemplate,
  DisplayTemplateAssignments,
  OutputAspectDescriptor,
  TemplateDiagnostic
} from './types'

export interface OutputValidationResult {
  outputId: DisplayOutputId
  resolution: ReturnType<typeof resolveVariant>
  warnings: TemplateDiagnostic[]
  /** True when a body (or first) region has a positive available box. */
  canFitAtMinimum: boolean
}

export interface TemplateOutputsValidation {
  results: OutputValidationResult[]
  /** Flattened actionable diagnostics (warnings never block Go Live). */
  diagnostics: TemplateDiagnostic[]
  paginationAuthority: DisplayOutputId
  /** Stub shared page counts when authority page count is supplied. */
  pageCounts?: Record<DisplayOutputId, number>
}

const DEFAULT_OUTPUT_SIZES: Record<DisplayOutputId, { width: number; height: number }> = {
  audience: { width: 1920, height: 1080 },
  stage: { width: 1280, height: 720 },
  stream: { width: 1920, height: 1080 }
}

export function defaultOutputAspectDescriptors(): OutputAspectDescriptor[] {
  return (['audience', 'stage', 'stream'] as const).map((outputId) => ({
    outputId,
    ...DEFAULT_OUTPUT_SIZES[outputId]
  }))
}

/**
 * Validate a template against assigned output shapes.
 * Produces deterministic fallbacks via resolveVariant and non-blocking warnings.
 */
export function validateTemplateAgainstOutputs(args: {
  template: DisplayTemplate
  outputs?: OutputAspectDescriptor[]
  assignments?: DisplayTemplateAssignments
  /** Authority page count stub for multi-output page-count contract tests. */
  authorityPageCount?: number
  /**
   * Optional per-output "fits at minimum" overrides (VRS-120 will supply measurement).
   * When omitted, inferred from available-box area > 0 on the primary body region.
   */
  fitsAtMinimum?: Partial<Record<DisplayOutputId, boolean>>
}): TemplateOutputsValidation {
  const outputs = args.outputs ?? defaultOutputAspectDescriptors()
  const results: OutputValidationResult[] = []
  const diagnostics: TemplateDiagnostic[] = []
  const authority = resolvePaginationAuthority(args.assignments)

  for (const output of outputs) {
    const resolution = resolveVariant({
      template: args.template,
      outputWidth: output.width,
      outputHeight: output.height,
      declaredTarget: output.declaredTarget
    })

    const warnings: TemplateDiagnostic[] = resolution.diagnostics.map((d) => ({
      ...d,
      outputId: output.outputId
    }))

    const body =
      resolution.template.regions.find((r) => r.role === 'body') ?? resolution.template.regions[0]
    let canFitAtMinimum = true
    if (body) {
      const box = resolveAvailableBox({
        template: resolution.template,
        regionId: body.id,
        outputWidth: output.width,
        outputHeight: output.height,
        fitMode: resolution.fitMode
      })
      canFitAtMinimum = Boolean(box && box.width > 0 && box.height > 0)

      // Region entirely outside safe area → warning
      if (box && (box.width <= 0 || box.height <= 0)) {
        warnings.push({
          code: 'region_clipped',
          message: `Region “${body.id}” has no measurable area on ${output.outputId} (${aspectTargetLabel(resolution.target)}).`,
          severity: 'warning',
          outputId: output.outputId,
          regionId: body.id
        })
      }

      // Check regions that extend outside the safe usable frame
      for (const region of resolution.template.regions) {
        if (!region.visible) continue
        const safe = resolution.template.safeArea
        if (
          region.x < safe.left ||
          region.y < safe.top ||
          region.x + region.w > 100 - safe.right ||
          region.y + region.h > 100 - safe.bottom
        ) {
          warnings.push({
            code: 'out_of_safe_area',
            message: `Region “${region.id}” extends outside the safe area on ${output.outputId}.`,
            severity: 'warning',
            outputId: output.outputId,
            regionId: region.id
          })
        }
      }
    }

    if (resolution.kind === 'variant-required-fallback') {
      warnings.push({
        code: 'missing_variant_assignment',
        message: `Output ${output.outputId} (${Math.round(output.width)}×${Math.round(output.height)}) has no matching variant; deterministic base fallback applied.`,
        severity: 'warning',
        outputId: output.outputId
      })
    }

    results.push({
      outputId: output.outputId,
      resolution,
      warnings,
      canFitAtMinimum
    })
    diagnostics.push(...warnings)
  }

  let pageCounts: Record<DisplayOutputId, number> | undefined
  if (typeof args.authorityPageCount === 'number') {
    const fits: Partial<Record<DisplayOutputId, boolean>> = { ...args.fitsAtMinimum }
    for (const result of results) {
      if (fits[result.outputId] === undefined) {
        fits[result.outputId] = result.canFitAtMinimum
      }
    }
    // Force non-authority overflow when caller asserts fitsAtMinimum false
    const shared = resolveSharedPageCounts({
      authorityPageCount: args.authorityPageCount,
      authorityId: authority,
      outputs: outputs.map((o) => o.outputId),
      fitsAtMinimum: fits
    })
    pageCounts = shared.pageCounts
    diagnostics.push(...shared.warnings)
  }

  return {
    results,
    diagnostics,
    paginationAuthority: authority,
    pageCounts
  }
}

/** Human-readable one-liner for editor / pre-service banners. */
export function formatDiagnosticMessage(diagnostic: TemplateDiagnostic): string {
  return diagnostic.message
}

export function describeOutputCanvas(output: OutputAspectDescriptor): string {
  if (output.declaredTarget) {
    const dims = targetDimensions(output.declaredTarget)
    return `${output.outputId} · ${aspectTargetLabel(output.declaredTarget)} (${dims.width}×${dims.height})`
  }
  return `${output.outputId} · ${Math.round(output.width)}×${Math.round(output.height)}`
}
