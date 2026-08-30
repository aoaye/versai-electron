export const NATIVE_DECK_SCHEMA_VERSION = 1 as const
export const DEFAULT_REFERENCE_WIDTH = 1920
export const DEFAULT_REFERENCE_HEIGHT = 1080

export interface Transform {
  /** Percentage of the reference canvas (0–100). */
  x: number
  /** Percentage of the reference canvas (0–100). */
  y: number
  /** Percentage of the reference canvas (0–100). */
  w: number
  /** Percentage of the reference canvas (0–100). */
  h: number
  /** Degrees clockwise about the element centre. Omitted / undefined means 0. */
  rotation?: number
}

export interface AssetRef {
  kind: 'path'
  path: string
}

export type TextMark =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'underline' }
  | { type: 'color'; value: string }
  | { type: 'fontSize'; value: number }
  | { type: 'fontFamily'; value: string }

export interface TextStyle {
  color?: string
  fontSize?: number
  fontFamily?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

export interface BoxStyle {
  backgroundColor?: string
  borderColor?: string
  borderWidth?: number
  borderRadius?: number
  opacity?: number
}

export interface RichTextSpan {
  text: string
  marks?: TextMark[]
}

export interface RichTextBlock {
  type: 'paragraph'
  align?: 'left' | 'center' | 'right' | 'justify'
  spans: RichTextSpan[]
}

export interface RichTextDocument {
  blocks: RichTextBlock[]
}

interface NativeElementBase {
  id: string
  transform: Transform
  zIndex: number
  locked?: boolean
  groupId?: string
}

export interface NativeRichTextElement extends NativeElementBase {
  kind: 'richText'
  boxStyle?: BoxStyle
  textStyle?: TextStyle
  content: RichTextDocument
}

export interface NativeImageElement extends NativeElementBase {
  kind: 'image'
  asset: AssetRef
  objectFit?: 'contain' | 'cover' | 'fill'
}

export interface NativeShapeElement extends NativeElementBase {
  kind: 'shape'
  shapeType: 'rect' | 'ellipse' | 'line'
  boxStyle?: BoxStyle
}

export interface NativeVideoElement extends NativeElementBase {
  kind: 'video'
  asset: AssetRef
}

export type NativeElement =
  | NativeRichTextElement
  | NativeImageElement
  | NativeShapeElement
  | NativeVideoElement

export type NativeSlideBackground =
  | { kind: 'color'; color: string }
  | { kind: 'image'; asset: AssetRef }
  | { kind: 'video'; asset: AssetRef }
  | { kind: 'none' }

export interface NativeSlide {
  /** Stable UUID for newly migrated slides; existing legacy ids are preserved. */
  id: string
  notes?: string
  transition?: 'cut' | 'fade'
  transitionDuration?: number
  duration?: number
  background?: NativeSlideBackground
  elements: NativeElement[]
}

export interface NamedResource {
  name: string
  asset: AssetRef
}

export interface NativeDeckDocument {
  schemaVersion: typeof NATIVE_DECK_SCHEMA_VERSION
  referenceWidth: number
  referenceHeight: number
  slides: NativeSlide[]
  resources?: NamedResource[]
}

export interface NativeDeckEnvelope extends NativeDeckDocument {
  type: 'native'
  loop: boolean
}
