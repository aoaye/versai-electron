import type { BoxStyle, TextStyle } from '../slideDocuments/types'

export const DISPLAY_TEMPLATE_FORMAT_VERSION = 1 as const

export type TemplateEdges = {
  top: number
  right: number
  bottom: number
  left: number
}

export type DisplayTemplateRegionRole =
  | 'body'
  | 'reference'
  | 'title'
  | 'section'
  | 'speaker'
  | 'caption'
  | 'custom'

export type DisplayTemplateFitPriority = 'preserve-font' | 'balanced' | 'minimize-pages'

export type DisplayTemplateSizeMode = 'fixed' | 'auto-fit'

export type DisplayTemplateAspectPolicy = 'scale' | 'letterbox' | 'crop' | 'variant-required'

/** Named aspect families for template variants (VRS-159). Rejected: width-only breakpoints. */
export type DisplayAspectFamily = '16:9' | '16:10' | '4:3' | 'portrait' | 'ultrawide' | 'custom'

export interface DisplayAspectTarget {
  family: DisplayAspectFamily
  /** Required when family is `custom`; ignored for named families (canonical sizes used). */
  width?: number
  height?: number
}

export type DisplayTemplateBackground =
  | { mode: 'theme' }
  | { mode: 'black' }
  | { mode: 'green' }
  | { mode: 'transparent' }
  | { mode: 'none' }
  | { mode: 'custom'; color: string }

/** Declared and persisted here; honouring split budgets is VRS-124. */
export interface DisplayTemplateSplitRules {
  maxCharacters?: number
  maxWords?: number
  maxLines?: number
  linesPerSlide?: number
}

export interface DisplayTemplateRegion {
  id: string
  role: DisplayTemplateRegionRole
  /** Percentage of output width (0–100). */
  x: number
  /** Percentage of output height (0–100). */
  y: number
  /** Percentage of output width (0–100). */
  w: number
  /** Percentage of output height (0–100). */
  h: number
  /** Inner padding as percent of the region box. */
  padding: TemplateEdges
  horizontalAlign: 'start' | 'center' | 'end'
  verticalAlign: 'start' | 'center' | 'end'
  visible: boolean
  zIndex: number
  textStyle: TextStyle
  boxStyle: BoxStyle
  sizeMode: DisplayTemplateSizeMode
  preferredSizePt: number
  minSizePt: number
  fitPriority: DisplayTemplateFitPriority
}

/**
 * Sparse region override for an aspect variant. Only changed properties are stored;
 * missing keys inherit from the base template region with the same id (VRS-159).
 */
export type DisplayTemplateRegionOverride = { id: string } & Partial<
  Omit<DisplayTemplateRegion, 'id'>
>

/**
 * Aspect-specific sparse overlay on a DisplayTemplate base.
 * Variants inherit explicitly; duplicated complete templates would drift.
 */
export interface DisplayTemplateVariant {
  id: string
  name?: string
  target: DisplayAspectTarget
  regionOverrides?: DisplayTemplateRegionOverride[]
  safeArea?: TemplateEdges
  aspectPolicy?: DisplayTemplateAspectPolicy
  referenceWidth?: number
  referenceHeight?: number
  background?: DisplayTemplateBackground
  splitRules?: DisplayTemplateSplitRules
}

export interface DisplayTemplate {
  id: string
  name: string
  formatVersion: number
  isBuiltIn: boolean
  revision: number
  referenceWidth: number
  referenceHeight: number
  aspectPolicy: DisplayTemplateAspectPolicy
  safeArea: TemplateEdges
  regions: DisplayTemplateRegion[]
  background: DisplayTemplateBackground
  splitRules: DisplayTemplateSplitRules
  /** Sparse aspect overlays; absent means base-only (VRS-159). */
  variants?: DisplayTemplateVariant[]
}

/** Mirrors ProjectItem['type'] without importing types.ts (avoids cycles). */
export type DisplayContentType = 'song' | 'scripture' | 'presentation' | 'media' | 'other'
export type DisplayOutputId = 'audience' | 'stage' | 'stream'

/**
 * Per-content-type defaults apply to every output until an output override is set.
 * VRS-119 edits this matrix; VRS-123 makes non-scripture rows live end-to-end.
 */
export interface DisplayTemplateAssignments {
  defaults: Partial<Record<DisplayContentType, string>>
  byOutput?: Partial<Record<DisplayOutputId, Partial<Record<DisplayContentType, string>>>>
  /**
   * Output whose geometry drives generated page count for a cue (VRS-159 / VRS-121).
   * Default Audience. Other outputs auto-fit the same pages and report overflow.
   */
  paginationAuthority?: DisplayOutputId
}

/** How resolveVariant selected or fitted a template for an output shape. */
export type VariantResolutionKind =
  | 'exact'
  | 'inherited'
  | 'scale'
  | 'letterbox'
  | 'crop'
  | 'variant-required-fallback'

export type TemplateDiagnosticSeverity = 'info' | 'warning' | 'error'

export interface TemplateDiagnostic {
  code: string
  message: string
  severity: TemplateDiagnosticSeverity
  outputId?: DisplayOutputId
  regionId?: string
  variantId?: string
}

/**
 * Pixel content box for VRS-120 measurement after safe area, region, border, and padding.
 * No text measurement here — geometry only.
 */
export interface AvailableBox {
  regionId: string
  /** Outer output canvas size used for resolution. */
  outputWidth: number
  outputHeight: number
  /** Template frame mapped into the output (letterbox/crop/scale). */
  frameX: number
  frameY: number
  frameWidth: number
  frameHeight: number
  /** Measurable content rectangle in output pixels. */
  x: number
  y: number
  width: number
  height: number
}

/** Declared or measured output canvas for variant resolution. */
export interface OutputAspectDescriptor {
  outputId: DisplayOutputId
  width: number
  height: number
  /** Optional explicit target; when absent, family is inferred from width/height. */
  declaredTarget?: DisplayAspectTarget
}

export const ZERO_EDGES: TemplateEdges = { top: 0, right: 0, bottom: 0, left: 0 }
