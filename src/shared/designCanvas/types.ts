/** Axis-aligned rectangle in document percentages (0–100) or viewport pixels. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

export interface CanvasViewport {
  /** Pixel width of the canvas host. */
  viewportWidth: number
  /** Pixel height of the canvas host. */
  viewportHeight: number
  /** Document reference width in pixels (e.g. 1920). */
  referenceWidth: number
  /** Document reference height in pixels (e.g. 1080). */
  referenceHeight: number
  /** Zoom multiplier (1 = 100%). */
  zoom: number
  /** Pan offset in viewport pixels (positive moves the stage right/down). */
  panX: number
  panY: number
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

export type DistributeAxis = 'horizontal' | 'vertical'

export type SnapSourceKind = 'canvas' | 'safeArea' | 'guide' | 'elementEdge' | 'elementCentre'

export interface SnapGuide {
  id: string
  orientation: 'horizontal' | 'vertical'
  /** Document percentage along the axis (x for vertical guides, y for horizontal). */
  position: number
}

export interface SafeAreaInsets {
  /** Inset from each edge in document percentages. */
  top: number
  right: number
  bottom: number
  left: number
}

export interface SnapCandidate {
  kind: SnapSourceKind
  orientation: 'horizontal' | 'vertical'
  /** Document percentage position of the snap line. */
  position: number
  sourceId?: string
}

export interface SnapResult {
  x: number
  y: number
  snappedX: boolean
  snappedY: boolean
  active: SnapCandidate[]
}

export interface HitTestTarget {
  id: string
  x: number
  y: number
  w: number
  h: number
  rotation?: number
  zIndex: number
  locked?: boolean
  /** Operator group id when present; used to preview group transforms together. */
  groupId?: string
}
