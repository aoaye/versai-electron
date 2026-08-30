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

export type TextOutline = { color: string; width: number }

export type TextShadow = {
  color: string
  blur: number
  offsetX: number
  offsetY: number
}

export type TextMark =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'underline' }
  | { type: 'strikethrough' }
  | { type: 'superscript' }
  | { type: 'subscript' }
  | { type: 'color'; value: string }
  | { type: 'highlight'; value: string }
  | { type: 'fontSize'; value: number }
  | { type: 'fontFamily'; value: string }
  | { type: 'letterSpacing'; value: number }
  | { type: 'outline'; color: string; width: number }
  | { type: 'shadow'; color: string; blur: number; offsetX: number; offsetY: number }

export type BoxPadding = number | { top: number; right: number; bottom: number; left: number }

export type TextOverflowMode = 'fixed' | 'shrink'

export interface TextStyle {
  color?: string
  fontSize?: number
  fontFamily?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
  letterSpacing?: number
  lineHeight?: number
  paragraphSpacing?: number
  highlight?: string
  outline?: TextOutline
  shadow?: TextShadow
}

export interface BoxStyle {
  backgroundColor?: string
  borderColor?: string
  borderWidth?: number
  borderRadius?: number
  opacity?: number
  padding?: BoxPadding
  overflow?: TextOverflowMode
  minFontSizePt?: number
  verticalAlign?: 'top' | 'middle' | 'bottom'
  horizontalAlign?: 'left' | 'center' | 'right'
}

export interface RichTextSpan {
  text: string
  marks?: TextMark[]
}

export type RichTextBlockType = 'paragraph' | 'bullet' | 'numbered'

export interface RichTextBlock {
  type: RichTextBlockType
  align?: 'left' | 'center' | 'right' | 'justify'
  /** Nesting level for lists (0 = top). */
  indent?: number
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
