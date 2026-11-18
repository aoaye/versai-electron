import type { CSSProperties } from 'react'
import {
  alignToJustify,
  alignToTextAlign,
  preferredSizeToCqw,
  regionContentBox,
  type DisplayTemplate,
  type DisplayTemplateRegion
} from '../../../shared/displayTemplates'
import { textStyleToCss } from './renderRichTextDocument'

export function regionBoxStyle(
  region: DisplayTemplateRegion,
  safeArea?: DisplayTemplate['safeArea']
): CSSProperties {
  const box = regionContentBox(region)
  const safeLeft = safeArea?.left ?? 0
  const safeTop = safeArea?.top ?? 0
  const safeRight = 100 - (safeArea?.right ?? 0)
  const safeBottom = 100 - (safeArea?.bottom ?? 0)
  const clampedLeft = Math.max(safeLeft, box.left)
  const clampedTop = Math.max(safeTop, box.top)
  const clampedRight = Math.min(safeRight, box.left + box.width)
  const clampedBottom = Math.min(safeBottom, box.top + box.height)
  const style: CSSProperties = {
    position: 'absolute',
    left: `${clampedLeft}%`,
    top: `${clampedTop}%`,
    width: `${Math.max(0, clampedRight - clampedLeft)}%`,
    height: `${Math.max(0, clampedBottom - clampedTop)}%`,
    zIndex: region.zIndex,
    display: 'flex',
    flexDirection: 'column',
    alignItems: alignToJustify(region.horizontalAlign),
    justifyContent: alignToJustify(region.verticalAlign),
    textAlign: alignToTextAlign(region.horizontalAlign),
    overflow: 'hidden',
    boxSizing: 'border-box'
  }
  const bs = region.boxStyle
  if (bs.backgroundColor) style.backgroundColor = bs.backgroundColor
  if (bs.borderColor) style.borderColor = bs.borderColor
  if (bs.borderWidth !== undefined) style.borderWidth = bs.borderWidth
  if (bs.borderWidth) style.borderStyle = 'solid'
  if (bs.borderRadius !== undefined) style.borderRadius = bs.borderRadius
  if (bs.opacity !== undefined) style.opacity = bs.opacity
  return style
}

export function regionTextStyleCss(
  region: DisplayTemplateRegion,
  fallbackColor: string
): CSSProperties {
  const chrome = textStyleToCss(region.textStyle)
  const rest = { ...chrome }
  delete rest.backgroundColor
  return {
    ...rest,
    color: region.textStyle.color ?? fallbackColor,
    fontSize: undefined
  }
}

export function regionFontSize(
  region: DisplayTemplateRegion,
  template: DisplayTemplate,
  _compact: boolean,
  resolvedFontScale?: number
): string {
  void _compact
  const scale =
    region.sizeMode === 'auto-fit' && typeof resolvedFontScale === 'number' && resolvedFontScale > 0
      ? resolvedFontScale
      : 1
  const pt = region.preferredSizePt * scale
  return `${preferredSizeToCqw(pt, template.referenceWidth)}cqw`
}
