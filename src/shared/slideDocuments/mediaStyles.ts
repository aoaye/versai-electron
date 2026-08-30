import type { BoxStyle, FocalPoint, ImageCrop } from './types'
import type { ResolvedDeckAsset } from './assetResolve'

export type ObjectFitMode = 'contain' | 'cover' | 'fill'

export interface ImageMediaStyleInput {
  objectFit?: ObjectFitMode
  crop?: ImageCrop
  focalPoint?: FocalPoint
  resolved: ResolvedDeckAsset
}

/** CSS background styles for image elements — shared by editor and output. */
export function imageBackgroundStyle(input: ImageMediaStyleInput): Record<string, string> {
  const fit = input.objectFit ?? 'contain'
  const focalX = ((input.focalPoint?.x ?? 0.5) * 100).toFixed(2)
  const focalY = ((input.focalPoint?.y ?? 0.5) * 100).toFixed(2)
  const position = `${focalX}% ${focalY}%`

  if (input.resolved.status !== 'ok' || !input.resolved.url) {
    return {
      backgroundColor: 'rgba(0,0,0,0.35)'
    }
  }

  if (input.crop) {
    const { x, y, w, h } = input.crop
    // background-size / position map the cropped region into the element box.
    const sizeX = w > 0 ? 100 / w : 100
    const sizeY = h > 0 ? 100 / h : 100
    const posX = w > 0 ? (-x / w) * 100 : 0
    const posY = h > 0 ? (-y / h) * 100 : 0
    return {
      backgroundImage: `url(${input.resolved.url})`,
      backgroundRepeat: 'no-repeat',
      backgroundSize: `${sizeX * 100}% ${sizeY * 100}%`,
      backgroundPosition: `${posX}% ${posY}%`
    }
  }

  return {
    backgroundImage: `url(${input.resolved.url})`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: fit,
    backgroundPosition: position
  }
}

export interface ShapeStyleInput {
  shapeType: 'rect' | 'ellipse' | 'line'
  boxStyle?: BoxStyle
}

/** Inline styles for shape elements — shared by editor and output. */
export function shapeElementStyle(input: ShapeStyleInput): Record<string, string | number> {
  const fill = input.boxStyle?.backgroundColor || 'rgba(255,255,255,0.2)'
  const borderWidth = input.boxStyle?.borderWidth ?? 0
  const borderColor = input.boxStyle?.borderColor || '#ffffff'
  const opacity = input.boxStyle?.opacity
  const radius =
    input.shapeType === 'ellipse'
      ? 9999
      : input.boxStyle?.borderRadius !== undefined
        ? input.boxStyle.borderRadius
        : 0

  if (input.shapeType === 'line') {
    return {
      backgroundColor: 'transparent',
      borderTopWidth: Math.max(1, borderWidth || 2),
      borderTopStyle: 'solid',
      borderTopColor: borderColor || fill,
      height: 0,
      width: '100%',
      alignSelf: 'center',
      ...(opacity !== undefined ? { opacity } : {})
    }
  }

  return {
    backgroundColor: fill,
    borderRadius: radius,
    ...(borderWidth > 0
      ? {
          borderWidth,
          borderStyle: 'solid',
          borderColor
        }
      : {}),
    ...(opacity !== undefined ? { opacity } : {})
  }
}

export interface VideoPlaceholderStyleInput {
  resolved: ResolvedDeckAsset
  posterResolved?: ResolvedDeckAsset
}

/** Static/muted editor + projection placeholder styles for video elements. */
export function videoPlaceholderStyle(input: VideoPlaceholderStyleInput): Record<string, string> {
  const poster = input.posterResolved
  if (poster?.status === 'ok' && poster.url) {
    return {
      backgroundImage: `url(${poster.url})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
      backgroundColor: '#000000'
    }
  }
  if (input.resolved.status === 'ok' && input.resolved.url) {
    return { backgroundColor: 'rgba(0,0,0,0.55)' }
  }
  return { backgroundColor: 'rgba(0,0,0,0.35)' }
}
