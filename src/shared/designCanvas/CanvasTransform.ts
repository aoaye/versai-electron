import type { CanvasViewport, Point, Rect } from './types'

export const MIN_ZOOM = 0.25
export const MAX_ZOOM = 4
export const ROUND_TRIP_TOLERANCE = 0.01

export interface CanvasTransform {
  readonly viewport: CanvasViewport
  /** Viewport pixels per document percentage unit (along both axes after letterbox). */
  readonly scaleX: number
  readonly scaleY: number
  /** Stage (document canvas) rect in viewport pixels. */
  readonly stage: Rect
  docPercentToViewport(point: Point): Point
  viewportToDocPercent(point: Point): Point
  docRectToViewport(rect: Rect): Rect
  viewportRectToDoc(rect: Rect): Rect
}

function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/**
 * Letterboxed stage: fit the reference aspect into the viewport at the given zoom,
 * then apply pan. Document coordinates are percentages of the reference canvas.
 */
export function createCanvasTransform(input: CanvasViewport): CanvasTransform {
  const viewport: CanvasViewport = {
    ...input,
    zoom: clampZoom(input.zoom),
    viewportWidth: Math.max(1, input.viewportWidth),
    viewportHeight: Math.max(1, input.viewportHeight),
    referenceWidth: Math.max(1, input.referenceWidth),
    referenceHeight: Math.max(1, input.referenceHeight)
  }

  const fit = Math.min(
    viewport.viewportWidth / viewport.referenceWidth,
    viewport.viewportHeight / viewport.referenceHeight
  )
  const pixelScale = fit * viewport.zoom
  const stageW = viewport.referenceWidth * pixelScale
  const stageH = viewport.referenceHeight * pixelScale
  const stageX = (viewport.viewportWidth - stageW) / 2 + viewport.panX
  const stageY = (viewport.viewportHeight - stageH) / 2 + viewport.panY
  const stage: Rect = { x: stageX, y: stageY, w: stageW, h: stageH }
  const scaleX = stageW / 100
  const scaleY = stageH / 100

  function docPercentToViewport(point: Point): Point {
    return {
      x: stage.x + point.x * scaleX,
      y: stage.y + point.y * scaleY
    }
  }

  function viewportToDocPercent(point: Point): Point {
    return {
      x: (point.x - stage.x) / scaleX,
      y: (point.y - stage.y) / scaleY
    }
  }

  function docRectToViewport(rect: Rect): Rect {
    const topLeft = docPercentToViewport({ x: rect.x, y: rect.y })
    return {
      x: topLeft.x,
      y: topLeft.y,
      w: rect.w * scaleX,
      h: rect.h * scaleY
    }
  }

  function viewportRectToDoc(rect: Rect): Rect {
    const topLeft = viewportToDocPercent({ x: rect.x, y: rect.y })
    return {
      x: topLeft.x,
      y: topLeft.y,
      w: rect.w / scaleX,
      h: rect.h / scaleY
    }
  }

  return {
    viewport,
    scaleX,
    scaleY,
    stage,
    docPercentToViewport,
    viewportToDocPercent,
    docRectToViewport,
    viewportRectToDoc
  }
}

/** Zoom that fits the stage into the viewport with optional padding (viewport px). */
export function zoomToFit(
  viewportWidth: number,
  viewportHeight: number,
  referenceWidth: number,
  referenceHeight: number,
  padding = 0
): number {
  const availW = Math.max(1, viewportWidth - padding * 2)
  const availH = Math.max(1, viewportHeight - padding * 2)
  const fit = Math.min(availW / referenceWidth, availH / referenceHeight)
  const baseFit = Math.min(viewportWidth / referenceWidth, viewportHeight / referenceHeight)
  if (baseFit <= 0) return 1
  return clampZoom(fit / baseFit)
}

export function normalizeRotation(rotation: number | undefined): number {
  if (rotation === undefined || !Number.isFinite(rotation)) return 0
  let value = rotation % 360
  if (value > 180) value -= 360
  if (value <= -180) value += 360
  return value
}
