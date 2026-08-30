export const NATIVE_DECK_SCHEMA_VERSION = 2 as const
export const DEFAULT_REFERENCE_WIDTH = 1920
export const DEFAULT_REFERENCE_HEIGHT = 1080

/** Maximum nesting depth for operator groups (root group = depth 1). */
export const MAX_GROUP_DEPTH = 8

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

/** Normalized crop rectangle in asset space (0–1). */
export interface ImageCrop {
  x: number
  y: number
  w: number
  h: number
}

/** Focal point in (cropped) image space (0–1). */
export interface FocalPoint {
  x: number
  y: number
}

/** Operator group registry entry (VRS-157). Nested via parentGroupId. */
export interface SlideGroup {
  id: string
  name?: string
  parentGroupId?: string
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
  /** Operator-facing display name (layers panel). */
  name?: string
  /** When true, omitted from presentation projection / output. */
  hidden?: boolean
}

export interface NativeRichTextElement extends NativeElementBase {
  kind: 'richText'
  boxStyle?: BoxStyle
  textStyle?: TextStyle
  content: RichTextDocument
  /** Named text style reference (VRS-158). */
  textStyleId?: string
  /** Named box style reference (VRS-158). */
  boxStyleId?: string
  /** Named colour style reference for glyph fill (VRS-158). */
  colorStyleId?: string
  /** Property-level overrides over resolved named text style. */
  textStyleOverrides?: TextStyle
  /** Property-level overrides over resolved named box style. */
  boxStyleOverrides?: BoxStyle
}

export interface NativeImageElement extends NativeElementBase {
  kind: 'image'
  asset: AssetRef
  objectFit?: 'contain' | 'cover' | 'fill'
  crop?: ImageCrop
  focalPoint?: FocalPoint
}

export interface NativeShapeElement extends NativeElementBase {
  kind: 'shape'
  shapeType: 'rect' | 'ellipse' | 'line'
  boxStyle?: BoxStyle
  boxStyleId?: string
  boxStyleOverrides?: BoxStyle
}

export interface NativeVideoElement extends NativeElementBase {
  kind: 'video'
  asset: AssetRef
  /** Default true — editor never auto-plays audio. */
  muted?: boolean
  loop?: boolean
  poster?: AssetRef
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
  /** Optional operator group registry (VRS-157). */
  groups?: SlideGroup[]
  /** Provenance: layout this slide was created/applied from (VRS-158). */
  layoutId?: string
  /** Optional active deck theme for this slide (VRS-158). */
  themeId?: string
  /** Named colour style for solid colour backgrounds (VRS-158). */
  backgroundColorStyleId?: string
}

export interface NamedResource {
  name: string
  asset: AssetRef
}

export type NamedStyleKind = 'color' | 'text' | 'box'

export type LayoutPlaceholderRole = 'title' | 'body' | 'media' | 'background' | 'custom'

export interface NamedStyleBase {
  id: string
  name: string
  revision: number
  isBuiltIn?: boolean
  /** Same-kind parent style; cycles are rejected by the resolver. */
  basedOnId?: string
}

export interface ColorNamedStyle extends NamedStyleBase {
  kind: 'color'
  color: string
}

export interface TextNamedStyle extends NamedStyleBase {
  kind: 'text'
  textStyle: TextStyle
}

export interface BoxNamedStyle extends NamedStyleBase {
  kind: 'box'
  boxStyle: BoxStyle
}

export type NamedStyle = ColorNamedStyle | TextNamedStyle | BoxNamedStyle

export interface DeckTheme {
  id: string
  name: string
  revision: number
  isBuiltIn?: boolean
  /** Ordered named-style ids belonging to this theme. */
  styleIds: string[]
  defaultBackgroundColorStyleId?: string
  defaultTextColorStyleId?: string
}

export interface LayoutPlaceholder {
  id: string
  role: LayoutPlaceholderRole
  /** Element id within the layout template. */
  elementId: string
  label?: string
  required?: boolean
}

export interface NativeSlideLayout {
  id: string
  name: string
  revision: number
  isBuiltIn?: boolean
  referenceWidth?: number
  referenceHeight?: number
  background?: NativeSlideBackground
  elements: NativeElement[]
  placeholders: LayoutPlaceholder[]
}

export interface NativeDeckDocument {
  schemaVersion: typeof NATIVE_DECK_SCHEMA_VERSION
  referenceWidth: number
  referenceHeight: number
  slides: NativeSlide[]
  resources?: NamedResource[]
  /** Deck-scoped themes (VRS-158). */
  themes?: DeckTheme[]
  /** Deck-scoped named colour/text/box styles (VRS-158). */
  namedStyles?: NamedStyle[]
  /** Reusable slide layouts with placeholders (VRS-158). */
  layouts?: NativeSlideLayout[]
}

export interface NativeDeckEnvelope extends NativeDeckDocument {
  type: 'native'
  loop: boolean
}
