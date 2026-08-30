import { targetDimensions } from './aspectFamilies'
import { regionContentBox } from './geometry'
import type {
  AvailableBox,
  DisplayAspectTarget,
  DisplayTemplate,
  DisplayTemplateRegion
} from './types'

export type TemplateFitMode = 'none' | 'scale' | 'letterbox' | 'crop'

export interface TemplateFrameRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Map the template reference frame into output pixels under a fit policy.
 * Percent geometry is evaluated relative to this frame.
 */
export function mapTemplateFrameToOutput(args: {
  referenceWidth: number
  referenceHeight: number
  outputWidth: number
  outputHeight: number
  fitMode: TemplateFitMode
}): TemplateFrameRect {
  const refW = Math.max(1, args.referenceWidth)
  const refH = Math.max(1, args.referenceHeight)
  const outW = Math.max(1, args.outputWidth)
  const outH = Math.max(1, args.outputHeight)

  if (args.fitMode === 'none' || args.fitMode === 'scale') {
    return { x: 0, y: 0, width: outW, height: outH }
  }

  const scaleFit = Math.min(outW / refW, outH / refH)
  const scaleCover = Math.max(outW / refW, outH / refH)
  const scale = args.fitMode === 'letterbox' ? scaleFit : scaleCover
  const width = refW * scale
  const height = refH * scale
  return {
    x: (outW - width) / 2,
    y: (outH - height) / 2,
    width,
    height
  }
}

function borderInsetPx(region: DisplayTemplateRegion): number {
  const borderWidth = region.boxStyle?.borderWidth
  if (typeof borderWidth !== 'number' || !(borderWidth > 0)) return 0
  // borderWidth is stored in CSS px relative to reference; applied as-is at frame scale.
  return borderWidth
}

/**
 * Resolve the measurable content box for a region on an output canvas (VRS-159 → VRS-120).
 * Subtracts safe area, region bounds, border, and padding. No text measurement.
 */
export function resolveAvailableBox(args: {
  template: DisplayTemplate
  regionId: string
  outputWidth: number
  outputHeight: number
  fitMode?: TemplateFitMode
}): AvailableBox | null {
  const region = args.template.regions.find((entry) => entry.id === args.regionId)
  if (!region || !region.visible) return null

  const fitMode = args.fitMode ?? 'none'
  const frame = mapTemplateFrameToOutput({
    referenceWidth: args.template.referenceWidth,
    referenceHeight: args.template.referenceHeight,
    outputWidth: args.outputWidth,
    outputHeight: args.outputHeight,
    fitMode
  })

  const safe = args.template.safeArea
  const safeLeft = (safe.left / 100) * frame.width
  const safeRight = (safe.right / 100) * frame.width
  const safeTop = (safe.top / 100) * frame.height
  const safeBottom = (safe.bottom / 100) * frame.height

  const usable = {
    x: frame.x + safeLeft,
    y: frame.y + safeTop,
    width: Math.max(0, frame.width - safeLeft - safeRight),
    height: Math.max(0, frame.height - safeTop - safeBottom)
  }

  // Region percentages are of the full template frame; clamp into the safe usable area.
  const regionLeft = frame.x + (region.x / 100) * frame.width
  const regionTop = frame.y + (region.y / 100) * frame.height

  const border = borderInsetPx(region)
  const contentPct = regionContentBox(region)
  // Content box percentages are of the region; convert via region pixel size.
  const padLeft = regionLeft + (contentPct.left - region.x) * (frame.width / 100)
  const padTop = regionTop + (contentPct.top - region.y) * (frame.height / 100)
  const padWidth = contentPct.width * (frame.width / 100)
  const padHeight = contentPct.height * (frame.height / 100)

  let x = padLeft + border
  let y = padTop + border
  let width = Math.max(0, padWidth - border * 2)
  let height = Math.max(0, padHeight - border * 2)

  // Intersect with safe usable area so content never measures into unsafe margins.
  const right = Math.min(x + width, usable.x + usable.width)
  const bottom = Math.min(y + height, usable.y + usable.height)
  x = Math.max(x, usable.x)
  y = Math.max(y, usable.y)
  width = Math.max(0, right - x)
  height = Math.max(0, bottom - y)

  // Also keep within the physical output for crop (frame may extend outside).
  const clipRight = Math.min(x + width, args.outputWidth)
  const clipBottom = Math.min(y + height, args.outputHeight)
  x = Math.max(0, x)
  y = Math.max(0, y)
  width = Math.max(0, clipRight - x)
  height = Math.max(0, clipBottom - y)

  return {
    regionId: region.id,
    outputWidth: args.outputWidth,
    outputHeight: args.outputHeight,
    frameX: frame.x,
    frameY: frame.y,
    frameWidth: frame.width,
    frameHeight: frame.height,
    x,
    y,
    width,
    height
  }
}

/** Convenience: available box using a declared aspect target's canonical size as the canvas. */
export function resolveAvailableBoxForTarget(args: {
  template: DisplayTemplate
  regionId: string
  target: DisplayAspectTarget
  fitMode?: TemplateFitMode
}): AvailableBox | null {
  const dims = targetDimensions(args.target)
  return resolveAvailableBox({
    template: args.template,
    regionId: args.regionId,
    outputWidth: dims.width,
    outputHeight: dims.height,
    fitMode: args.fitMode
  })
}

/**
 * Narrow an AvailableBox to one column for side-by-side dual translations (VRS-115 / VRS-120).
 * Columns are equal width; optional gap is shared between columns (not outside).
 */
export function resolveColumnAvailableBox(
  box: AvailableBox,
  columnIndex: number,
  columnCount: number,
  gapPx = 0
): AvailableBox {
  const count = Math.max(1, Math.floor(columnCount))
  const index = Math.max(0, Math.min(Math.floor(columnIndex), count - 1))
  const gap = Math.max(0, gapPx)
  const totalGap = gap * Math.max(0, count - 1)
  const colWidth = Math.max(0, (box.width - totalGap) / count)
  return {
    ...box,
    x: box.x + index * (colWidth + gap),
    width: colWidth
  }
}
