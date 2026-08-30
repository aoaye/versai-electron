import type { DisplayTemplateRegion, TemplateEdges } from './types'

/** Content box of a region as percentages of the output frame. */
export function regionContentBox(region: DisplayTemplateRegion): {
  left: number
  top: number
  width: number
  height: number
} {
  const pl = region.padding.left
  const pr = region.padding.right
  const pt = region.padding.top
  const pb = region.padding.bottom
  return {
    left: region.x + (region.w * pl) / 100,
    top: region.y + (region.h * pt) / 100,
    width: (region.w * (100 - pl - pr)) / 100,
    height: (region.h * (100 - pt - pb)) / 100
  }
}

/** Resolve preferred point size against the template reference width → CSS cq width units. */
export function preferredSizeToCqw(preferredSizePt: number, referenceWidth: number): number {
  const width = referenceWidth > 0 ? referenceWidth : 1920
  return (preferredSizePt / width) * 100
}

export function edgesEqual(a: TemplateEdges, b: TemplateEdges): boolean {
  return a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left
}

export function alignToJustify(
  align: 'start' | 'center' | 'end'
): 'flex-start' | 'center' | 'flex-end' {
  if (align === 'start') return 'flex-start'
  if (align === 'end') return 'flex-end'
  return 'center'
}

export function alignToTextAlign(align: 'start' | 'center' | 'end'): 'left' | 'center' | 'right' {
  if (align === 'start') return 'left'
  if (align === 'end') return 'right'
  return 'center'
}
